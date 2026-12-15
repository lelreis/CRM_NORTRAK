// Cancelamento do plano: o cliente continua no CRM e no Asaas (com o histórico),
// mas sem assinaturas e sem cobranças em aberto. Volta com uma nova assinatura ("Reativar").
// Diferente de "Remover", que exclui o cliente do Asaas.
import { prisma } from "../lib/prisma.js";
import { cancelarAssinatura, RegraError } from "./gestao-assinaturas.js";
import { cancelarCobranca } from "./gestao-cobrancas.js";
import { anotar } from "./reativacao.js";

/** O que será cancelado (para o aviso antes de confirmar). */
export async function previaCancelamento(clienteId: string) {
  const [assinaturas, cobrancas] = await Promise.all([
    prisma.assinatura.count({ where: { clienteId, removida: false } }),
    prisma.cobranca.count({ where: { clienteId, status: { in: ["PENDENTE", "VENCIDA"] }, asaasAssinaturaId: null } }),
  ]);
  return { assinaturas, cobrancasAvulsas: cobrancas };
}

export async function cancelarCliente(clienteId: string, d: { motivo: string; detalhe?: string | null }, usuario?: string) {
  const c = await prisma.cliente.findUnique({ where: { id: clienteId } });
  if (!c) throw new RegraError("Cliente não encontrado.", 404);
  if (c.removidoEm) throw new RegraError("Cliente removido. Restaure o cadastro antes.", 409);
  if (c.status === "CANCELADO") throw new RegraError("Cliente já está cancelado.", 409);

  // 1) assinaturas (ativas ou pausadas): o Asaas remove junto as cobranças em aberto delas
  const assinaturas = await prisma.assinatura.findMany({ where: { clienteId, removida: false }, select: { id: true } });
  for (const a of assinaturas) await cancelarAssinatura(a.id);

  // 2) cobranças avulsas e parcelamentos em aberto
  const abertas = await prisma.cobranca.findMany({
    where: { clienteId, status: { in: ["PENDENTE", "VENCIDA"] } },
    select: { id: true, asaasParcelamentoId: true },
  });
  const parcelamentos = new Set<string>();
  let cobrancas = 0;
  for (const x of abertas) {
    if (x.asaasParcelamentoId) {
      if (parcelamentos.has(x.asaasParcelamentoId)) continue;
      parcelamentos.add(x.asaasParcelamentoId);
    }
    cobrancas += (await cancelarCobranca(x.id, !!x.asaasParcelamentoId)).canceladas;
  }
  // Se algo acima falhar, nada é marcado como cancelado: é só tentar de novo (o que já foi cancelado não repete).

  // 3) anotação no CRM e no Asaas (o Asaas não tem status "cancelado" para cliente)
  const detalhe = d.detalhe?.trim() || null;
  const { observacoes, avisoAsaas } = await anotar(c, `CANCELADO · Motivo: ${d.motivo}${detalhe ? ` (${detalhe})` : ""} ·`);

  await prisma.cliente.update({
    where: { id: c.id },
    data: {
      status: "CANCELADO",
      canceladoEm: new Date(),
      motivoCancelamento: d.motivo,
      detalheCancelamento: detalhe,
      canceladoPor: usuario ?? null,
      observacoes,
    },
  });
  return { assinaturas: assinaturas.length, cobrancas, avisoAsaas };
}

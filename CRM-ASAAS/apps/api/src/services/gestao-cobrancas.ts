// Cobranças avulsas (e parceladas) criadas e alteradas pelo CRM direto no Asaas.
// Sempre: primeiro o Asaas, depois o banco do CRM.
import { prisma } from "../lib/prisma.js";
import { reativarSeCancelado } from "./reativacao.js";
import { asaas } from "../integrations/index.js";
import { METODO_PARA_ASAAS } from "../integrations/asaas/asaas.provider.js";
import type { CobrancaExterna, MetodoPagamento } from "../integrations/types.js";
import { corpoEncargos, RegraError, type Encargos } from "./gestao-assinaturas.js";
import { upsertCobranca } from "./sincronizacao-asaas.js";

export type DadosCobranca = {
  descricao: string;
  valor: number;
  metodo: MetodoPagamento;
  vencimento: string; // YYYY-MM-DD
  /** 1 = à vista; 2+ = parcelado */
  parcelas: number;
  /** no parcelamento: "valor" é o total ou o de cada parcela */
  valorDe: "total" | "parcela";
  encargos?: Encargos | null;
};

const ABERTAS = ["PENDENTE", "VENCIDA"] as const;

const resumo = (c: CobrancaExterna) => ({ id: c.id, linkPagamento: c.linkFatura, vencimento: c.vencimento, valor: c.valor, parcela: c.parcela ?? null });

async function buscarLocal(id: string) {
  const c = await prisma.cobranca.findUnique({ where: { id }, include: { cliente: { select: { id: true, nome: true } } } });
  if (!c || !c.asaasPaymentId) throw new RegraError("Cobrança não encontrada no Asaas.", 404);
  return c as typeof c & { asaasPaymentId: string };
}

// ---------- Criar ----------

export async function criarCobranca(clienteId: string, d: DadosCobranca) {
  const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } });
  if (!cliente) throw new RegraError("Cliente não encontrado.", 404);
  if (cliente.removidoEm) throw new RegraError("Cliente removido. Restaure o cadastro antes de criar uma cobrança.");
  if (!cliente.asaasCustomerId) throw new RegraError("Este cliente ainda não está no Asaas. Use \"Enviar ao Asaas\" na ficha antes de criar a cobrança.");

  const parcelado = d.parcelas > 1;
  const valorParcela = !parcelado ? d.valor : d.valorDe === "parcela" ? d.valor : d.valor / d.parcelas;
  if (valorParcela < 5) throw new RegraError("Cada parcela precisa ser de pelo menos R$ 5,00 (mínimo do Asaas).", 400);

  const primeira = await asaas.criarCobrancaAvulsa({
    customer: cliente.asaasCustomerId,
    billingType: METODO_PARA_ASAAS[d.metodo],
    dueDate: d.vencimento,
    description: d.descricao,
    externalReference: cliente.id,
    ...(parcelado
      ? { installmentCount: d.parcelas, ...(d.valorDe === "parcela" ? { installmentValue: d.valor } : { totalValue: d.valor }) }
      : { value: d.valor }),
    ...(await corpoEncargos(d.encargos)),
  });

  let todas: CobrancaExterna[] = [primeira];
  try {
    if (primeira.parcelamentoId) {
      todas = await asaas.cobrancasDoParcelamento(primeira.parcelamentoId).catch(() => [primeira]);
    }
    for (const c of todas) await upsertCobranca(c, cliente.id);
  } catch (e) {
    // não deixa cobrança "órfã" no Asaas se o banco falhar
    await (primeira.parcelamentoId ? asaas.removerParcelamento(primeira.parcelamentoId) : asaas.removerCobranca(primeira.id)).catch(() => {});
    throw e;
  }
  // cliente cancelado (ex.: removido e restaurado) volta ao fluxo: aguarda o pagamento
  await reativarSeCancelado(cliente.id);

  todas.sort((a, b) => (a.parcela ?? 0) - (b.parcela ?? 0) || a.vencimento.localeCompare(b.vencimento));
  return {
    parcelamentoId: primeira.parcelamentoId ?? null,
    parcelas: todas.length,
    total: todas.reduce((t, c) => t + c.valor, 0),
    cobrancas: todas.map(resumo),
  };
}

// ---------- Editar ----------

export async function editarCobranca(id: string, d: Omit<DadosCobranca, "parcelas" | "valorDe">) {
  const c = await buscarLocal(id);
  if (!(ABERTAS as readonly string[]).includes(c.status)) throw new RegraError("Só dá para editar cobranças pendentes ou vencidas.");
  const r = await asaas.atualizarCobranca(c.asaasPaymentId, {
    billingType: METODO_PARA_ASAAS[d.metodo],
    value: d.valor,
    dueDate: d.vencimento,
    description: d.descricao,
    ...(d.encargos ? await corpoEncargos(d.encargos) : {}),
  });
  await upsertCobranca(r, c.clienteId);
  return { id: c.id, cobranca: resumo(r) };
}

// ---------- Cancelar ----------

export async function cancelarCobranca(id: string, todoParcelamento: boolean) {
  const c = await buscarLocal(id);
  if (!(ABERTAS as readonly string[]).includes(c.status)) throw new RegraError("Só dá para cancelar cobranças pendentes ou vencidas. Cobrança paga se estorna.");
  if (todoParcelamento && c.asaasParcelamentoId) {
    await asaas.removerParcelamento(c.asaasParcelamentoId);
    const r = await prisma.cobranca.updateMany({
      where: { asaasParcelamentoId: c.asaasParcelamentoId, status: { in: [...ABERTAS] } },
      data: { status: "CANCELADA" },
    });
    return { id: c.id, canceladas: r.count };
  }
  await asaas.removerCobranca(c.asaasPaymentId);
  await prisma.cobranca.update({ where: { id: c.id }, data: { status: "CANCELADA" } });
  return { id: c.id, canceladas: 1 };
}

// ---------- Estornar ----------

export async function estornarCobranca(id: string, motivo?: string | null) {
  const c = await buscarLocal(id);
  if (c.status !== "PAGA") throw new RegraError("Só dá para estornar cobranças pagas.");
  if (c.metodo === "BOLETO") {
    throw new RegraError("Boleto pago não tem estorno automático pela API. Faça a devolução pelo painel do Asaas ou por Pix/transferência.");
  }
  const r = await asaas.estornarCobranca(c.asaasPaymentId, motivo ?? undefined);
  await upsertCobranca(r, c.clienteId);
  // o Asaas pode devolver "estorno em andamento": no CRM já fica como estornada
  if (r.status !== "ESTORNADA") await prisma.cobranca.update({ where: { id: c.id }, data: { status: "ESTORNADA" } });
  return { id: c.id, status: "ESTORNADA" as const };
}

// ---------- Visualização da fatura ----------

/**
 * Consulta no Asaas quando o cliente abriu a fatura/boleto das cobranças em aberto (até 10).
 * Complementa o webhook (PAYMENT_CHECKOUT_VIEWED / PAYMENT_BANK_SLIP_VIEWED), que avisa na hora.
 */
export async function atualizarVisualizacoes(clienteId: string) {
  const abertas = await prisma.cobranca.findMany({
    where: { clienteId, status: { in: [...ABERTAS] }, asaasPaymentId: { not: null } },
    select: { id: true, asaasPaymentId: true },
    orderBy: { vencimento: "asc" },
    take: 10,
  });
  const resultados = await Promise.allSettled(
    abertas.map(async (c) => {
      const v = await asaas.visualizacoes(c.asaasPaymentId!);
      const dados = {
        ...(v.fatura ? { faturaVistaEm: new Date(v.fatura) } : {}),
        ...(v.boleto ? { boletoVistoEm: new Date(v.boleto) } : {}),
      };
      if (Object.keys(dados).length) await prisma.cobranca.update({ where: { id: c.id }, data: dados });
      return { id: c.id, faturaVistaEm: v.fatura, boletoVistoEm: v.boleto };
    }),
  );
  return {
    consultadas: abertas.length,
    falhas: resultados.filter((r) => r.status === "rejected").length,
    cobrancas: resultados.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
  };
}

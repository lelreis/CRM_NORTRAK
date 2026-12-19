// Assinaturas criadas e alteradas pelo CRM direto no Asaas (POST / PUT / DELETE).
// Sempre: primeiro o Asaas, depois o banco do CRM.
import { prisma } from "../lib/prisma.js";
import { reativarSeCancelado } from "./reativacao.js";
import { asaas } from "../integrations/index.js";
import { METODO_PARA_ASAAS, type EncargosAsaas } from "../integrations/asaas/asaas.provider.js";
import type { MetodoPagamento } from "../integrations/types.js";
import { atualizarPlanoDoCliente, chaveDescricao, upsertAssinatura } from "./assinaturas.js";
import { upsertCobranca } from "./sincronizacao-asaas.js";

/** Erro de regra de negócio (vira 4xx com a mensagem para o usuário). */
export class RegraError extends Error {
  constructor(message: string, public statusCode = 409) {
    super(message);
  }
}

export type Encargos = { multa: number; juros: number; desconto: number; descontoDias: number };

export type DadosAssinatura = {
  planoId: string;
  valor: number;
  metodo: MetodoPagamento;
  ciclo: string;
  proximoVencimento: string; // YYYY-MM-DD
  descricao?: string | null;
  fimEm?: string | null;
  maxCobrancas?: number | null;
  /** null/ausente = usar os padrões de Gestão → Padrões de cobrança */
  encargos?: Encargos | null;
};

// ---------- Padrões de cobrança ----------

export async function lerPadroes() {
  const c = await prisma.configuracaoCobranca.findUnique({ where: { id: "padrao" } });
  return {
    usarPadraoAsaas: c?.usarPadraoAsaas ?? true,
    multa: Number(c?.multaPercentual ?? 2),
    juros: Number(c?.jurosMensal ?? 1),
    desconto: Number(c?.descontoPercentual ?? 0),
    descontoDias: c?.descontoDias ?? 0,
    grupoClientePadrao: c?.grupoClientePadrao ?? null,
    atualizadoEm: c?.updatedAt ?? null,
    usuario: c?.usuario ?? null,
  };
}

export async function salvarPadroes(d: Encargos & { usarPadraoAsaas: boolean; grupoClientePadrao?: string | null }, usuario?: string) {
  const dados = {
    grupoClientePadrao: d.grupoClientePadrao?.trim() || null,
    usarPadraoAsaas: d.usarPadraoAsaas,
    multaPercentual: d.multa,
    jurosMensal: d.juros,
    descontoPercentual: d.desconto,
    descontoDias: d.descontoDias,
    usuario,
  };
  await prisma.configuracaoCobranca.upsert({ where: { id: "padrao" }, create: { id: "padrao", ...dados }, update: dados });
  return lerPadroes();
}

/**
 * Monta multa/juros/desconto para o Asaas.
 * Sem personalização e com "usar padrão do Asaas": não envia multa/juros (o Asaas usa o da conta).
 */
export async function corpoEncargos(personalizado?: Encargos | null): Promise<EncargosAsaas> {
  const p = await lerPadroes();
  const e = personalizado ?? p;
  const corpo: EncargosAsaas = {};
  if (personalizado || !p.usarPadraoAsaas) {
    corpo.fine = { value: e.multa, type: "PERCENTAGE" };
    corpo.interest = { value: e.juros };
  }
  if (e.desconto > 0) corpo.discount = { value: e.desconto, dueDateLimitDays: e.descontoDias, type: "PERCENTAGE" };
  return corpo;
}

// ---------- Apoio ----------

/** A descrição define o plano pelo mapeamento: garante que ela aponta para o plano escolhido. */
async function garantirMapeamento(descricao: string, valor: number, planoId: string, usuario?: string) {
  const chave = chaveDescricao(descricao, valor);
  const mapa = await prisma.mapeamentoPlano.findUnique({ where: { chaveDescricao: chave }, include: { plano: true } });
  if (mapa && mapa.planoId !== planoId) {
    throw new RegraError(
      `A descrição "${descricao}" já está ligada ao plano "${mapa.plano.nome}" em Gestão → Planos do Asaas. Use outra descrição ou escolha esse plano.`,
    );
  }
  return { chave, criar: !mapa, usuario };
}

/** Traz do Asaas as cobranças da assinatura e devolve o link da próxima em aberto. */
async function sincronizarCobrancasDaAssinatura(asaasSubscriptionId: string, clienteId: string) {
  const cobrancas = await asaas.cobrancasDaAssinatura(asaasSubscriptionId);
  for (const cb of cobrancas) await upsertCobranca(cb, clienteId);
  const aberta = cobrancas
    .filter((c) => c.status === "PENDENTE" || c.status === "VENCIDA")
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento))[0];
  return aberta ? { linkPagamento: aberta.linkFatura, vencimento: aberta.vencimento, valor: aberta.valor } : null;
}

async function buscarLocal(id: string) {
  const a = await prisma.assinatura.findUnique({ where: { id }, include: { cliente: true } });
  if (!a || a.removida) throw new RegraError("Assinatura não encontrada.", 404);
  return a;
}

// ---------- Criar ----------

export async function criarAssinatura(clienteId: string, d: DadosAssinatura, usuario?: string) {
  const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } });
  if (!cliente) throw new RegraError("Cliente não encontrado.", 404);
  if (cliente.removidoEm) throw new RegraError("Cliente removido. Restaure o cadastro antes de criar uma assinatura.");
  if (!cliente.asaasCustomerId) throw new RegraError("Este cliente ainda não está no Asaas. Use \"Enviar ao Asaas\" na ficha antes de criar a assinatura.");

  const plano = await prisma.plano.findUnique({ where: { id: d.planoId } });
  if (!plano) throw new RegraError("Plano não encontrado.", 400);
  if (!plano.ativo) throw new RegraError(`O plano "${plano.nome}" está desativado.`, 400);

  const descricao = d.descricao?.trim() || plano.nome;
  const mapa = await garantirMapeamento(descricao, d.valor, plano.id, usuario);

  const s = await asaas.criarAssinatura({
    customer: cliente.asaasCustomerId,
    billingType: METODO_PARA_ASAAS[d.metodo],
    value: d.valor,
    nextDueDate: d.proximoVencimento,
    cycle: d.ciclo,
    description: descricao,
    ...(d.fimEm ? { endDate: d.fimEm } : {}),
    ...(d.maxCobrancas ? { maxPayments: d.maxCobrancas } : {}),
    externalReference: cliente.id,
    ...(await corpoEncargos(d.encargos)),
  });

  try {
    if (mapa.criar) {
      await prisma.mapeamentoPlano.upsert({
        where: { chaveDescricao: mapa.chave },
        create: { chaveDescricao: mapa.chave, planoId: plano.id, usuario },
        update: {},
      });
    }
    await upsertAssinatura(s, cliente.id);
    await atualizarPlanoDoCliente(cliente.id);
    // cliente cancelado (ex.: removido e restaurado) volta ao fluxo: aguarda o pagamento da nova assinatura
    await reativarSeCancelado(cliente.id);
  } catch (e) {
    // não deixa assinatura "órfã" cobrando no Asaas se o banco falhar
    await asaas.removerAssinatura(s.id).catch(() => {});
    throw e;
  }

  // a 1ª cobrança é gerada na hora; se falhar aqui, a sincronização/webhook traz depois
  const primeira = await sincronizarCobrancasDaAssinatura(s.id, cliente.id).catch(() => null);
  const local = await prisma.assinatura.findUniqueOrThrow({ where: { asaasSubscriptionId: s.id } });
  return { id: local.id, asaasSubscriptionId: s.id, primeiraCobranca: primeira };
}

// ---------- Editar ----------

export async function editarAssinatura(id: string, d: DadosAssinatura & { aplicarPendentes: boolean }, usuario?: string) {
  const a = await buscarLocal(id);
  const plano = await prisma.plano.findUnique({ where: { id: d.planoId } });
  if (!plano) throw new RegraError("Plano não encontrado.", 400);

  const descricao = d.descricao?.trim() || plano.nome;
  const mapa = await garantirMapeamento(descricao, d.valor, plano.id, usuario);

  const s = await asaas.atualizarAssinatura(a.asaasSubscriptionId, {
    billingType: METODO_PARA_ASAAS[d.metodo],
    value: d.valor,
    nextDueDate: d.proximoVencimento,
    cycle: d.ciclo,
    description: descricao,
    ...(d.fimEm ? { endDate: d.fimEm } : {}),
    updatePendingPayments: d.aplicarPendentes,
    ...(d.encargos ? await corpoEncargos(d.encargos) : {}),
  });

  if (mapa.criar) {
    await prisma.mapeamentoPlano.upsert({
      where: { chaveDescricao: mapa.chave },
      create: { chaveDescricao: mapa.chave, planoId: plano.id, usuario },
      update: {},
    });
  }
  await upsertAssinatura(s, a.clienteId);
  await prisma.assinatura.update({ where: { id: a.id }, data: { planoId: plano.id } });
  await atualizarPlanoDoCliente(a.clienteId);
  const proxima = await sincronizarCobrancasDaAssinatura(s.id, a.clienteId).catch(() => null);
  return { id: a.id, proximaCobranca: proxima };
}

// ---------- Pausar / reativar ----------

export async function mudarSituacao(id: string, situacao: "ACTIVE" | "INACTIVE") {
  const a = await buscarLocal(id);
  const s = await asaas.atualizarAssinatura(a.asaasSubscriptionId, { status: situacao });
  await upsertAssinatura(s, a.clienteId);
  return { id: a.id, situacao: s.status };
}

// ---------- Cancelar (remover no Asaas) ----------

export async function cancelarAssinatura(id: string) {
  const a = await buscarLocal(id);
  await asaas.removerAssinatura(a.asaasSubscriptionId);
  await prisma.$transaction([
    prisma.assinatura.update({ where: { id: a.id }, data: { removida: true, situacao: "INACTIVE" } }),
    // o Asaas remove junto as cobranças em aberto desta assinatura; as pagas ficam
    prisma.cobranca.updateMany({
      where: { asaasAssinaturaId: a.asaasSubscriptionId, status: { in: ["PENDENTE", "VENCIDA"] } },
      data: { status: "CANCELADA" },
    }),
  ]);
  await atualizarPlanoDoCliente(a.clienteId);
  const restantes = await prisma.assinatura.count({ where: { clienteId: a.clienteId, removida: false, situacao: "ACTIVE" } });
  return { id: a.id, assinaturasAtivasRestantes: restantes };
}

/** Link da próxima cobrança em aberto (busca no Asaas para vir atualizado). */
export async function linkPagamento(id: string) {
  const a = await buscarLocal(id);
  return sincronizarCobrancasDaAssinatura(a.asaasSubscriptionId, a.clienteId);
}

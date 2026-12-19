// Assinaturas do Asaas no CRM: importação, mapeamento "descrição → plano" e plano do cliente.
import type { Periodicidade } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { asaas } from "../integrations/index.js";
import { metodoDoAsaas, type AsaasSubscription } from "../integrations/asaas/asaas.provider.js";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "  Plano  MENSAL Ouro " → "plano mensal ouro" (sem acento, minúsculas, espaços simples). */
export const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Chave usada no mapeamento. Sem descrição, agrupa pelo valor. */
export const chaveDescricao = (descricao: string | null | undefined, valor: number) => {
  const d = descricao ? normalizar(descricao) : "";
  return (d || `(sem descrição) ${brl(valor)}`).slice(0, 191);
};

/** Quantas vezes por mês o ciclo cobra (para o MRR). */
export const FATOR_MENSAL: Record<string, number> = {
  WEEKLY: 52 / 12,
  BIWEEKLY: 26 / 12,
  MONTHLY: 1,
  BIMONTHLY: 1 / 2,
  QUARTERLY: 1 / 3,
  SEMIANNUALLY: 1 / 6,
  YEARLY: 1 / 12,
};

export const CICLO_PARA_PERIODICIDADE: Record<string, Periodicidade> = {
  MONTHLY: "MENSAL",
  QUARTERLY: "TRIMESTRAL",
  SEMIANNUALLY: "SEMESTRAL",
  YEARLY: "ANUAL",
};

const dataAsaas = (d: string | null | undefined) => (d ? new Date(`${d.slice(0, 10)}T12:00:00-03:00`) : null);

/** Cria/atualiza a assinatura local. Aplica o mapeamento de plano se existir. Retorna true se criou. */
export async function upsertAssinatura(s: AsaasSubscription, clienteId: string) {
  const chave = chaveDescricao(s.description, Number(s.value));
  const [mapa, existente] = await Promise.all([
    prisma.mapeamentoPlano.findUnique({ where: { chaveDescricao: chave } }),
    prisma.assinatura.findUnique({ where: { asaasSubscriptionId: s.id }, select: { id: true, planoId: true } }),
  ]);
  const campos = {
    clienteId,
    descricao: s.description ?? null,
    chaveDescricao: chave,
    valor: Number(s.value),
    ciclo: s.cycle,
    metodo: metodoDoAsaas(s.billingType),
    situacao: s.status,
    proximoVencimento: dataAsaas(s.nextDueDate),
    fimEm: dataAsaas(s.endDate),
    removida: !!s.deleted,
    criadaEm: dataAsaas(s.dateCreated),
    // sem mapeamento, mantém o plano já definido (ex.: escolhido ao criar a assinatura pelo CRM)
    planoId: mapa?.planoId ?? existente?.planoId ?? null,
  };
  if (existente) {
    await prisma.assinatura.update({ where: { id: existente.id }, data: campos });
    return false;
  }
  await prisma.assinatura.create({ data: { ...campos, asaasSubscriptionId: s.id } });
  return true;
}

/** Busca no Asaas e grava uma assinatura que ainda não existe no CRM (usado pelo webhook). */
export async function importarAssinatura(asaasSubscriptionId: string, clienteId: string) {
  const s = await asaas.buscarAssinatura(asaasSubscriptionId);
  await upsertAssinatura(s, clienteId);
  await atualizarPlanoDoCliente(clienteId);
}

/**
 * Define o plano do cliente a partir das assinaturas dele:
 * a ativa e mapeada com o próximo vencimento mais recente. Sem nenhuma mapeada, mantém o atual.
 */
export async function atualizarPlanoDoCliente(clienteId: string) {
  const subs = await prisma.assinatura.findMany({
    where: { clienteId, removida: false, planoId: { not: null } },
    select: { planoId: true, situacao: true, proximoVencimento: true },
  });
  if (!subs.length) return;
  subs.sort(
    (a, b) =>
      Number(b.situacao === "ACTIVE") - Number(a.situacao === "ACTIVE") ||
      (b.proximoVencimento?.getTime() ?? 0) - (a.proximoVencimento?.getTime() ?? 0),
  );
  await prisma.cliente.update({ where: { id: clienteId }, data: { planoId: subs[0]!.planoId } });
}

/** Sugere o plano do CRM cujo nome aparece na descrição (o nome mais longo vence: "360+" antes de "360"). */
export function sugerirPlano(chave: string, planos: { id: string; nome: string }[]) {
  const candidatos = planos
    .map((p) => ({ ...p, n: normalizar(p.nome) }))
    .filter((p) => p.n && chave.includes(p.n))
    .sort((a, b) => b.n.length - a.n.length);
  return candidatos[0]?.id ?? null;
}

/** Tabela de mapeamento: uma linha por descrição distinta encontrada nas assinaturas. */
export async function listarMapeamento() {
  const [grupos, ativas, mapeamentos, planos] = await Promise.all([
    prisma.assinatura.groupBy({
      by: ["chaveDescricao"],
      where: { removida: false },
      _count: { _all: true },
      _min: { valor: true },
      _max: { valor: true },
    }),
    prisma.assinatura.groupBy({ by: ["chaveDescricao"], where: { removida: false, situacao: "ACTIVE" }, _count: { _all: true } }),
    prisma.mapeamentoPlano.findMany(),
    prisma.plano.findMany({ select: { id: true, nome: true } }),
  ]);
  const exemplos = await Promise.all(
    grupos.map((g) =>
      prisma.assinatura.findFirst({ where: { chaveDescricao: g.chaveDescricao }, select: { descricao: true } }),
    ),
  );
  return grupos
    .map((g, i) => {
      const m = mapeamentos.find((x) => x.chaveDescricao === g.chaveDescricao);
      return {
        chave: g.chaveDescricao,
        descricao: exemplos[i]?.descricao ?? null,
        assinaturas: g._count._all,
        ativas: ativas.find((a) => a.chaveDescricao === g.chaveDescricao)?._count._all ?? 0,
        valorMin: Number(g._min.valor ?? 0),
        valorMax: Number(g._max.valor ?? 0),
        planoId: m?.planoId ?? null,
        sugestaoPlanoId: m ? null : sugerirPlano(g.chaveDescricao, planos),
      };
    })
    .sort((a, b) => b.assinaturas - a.assinaturas);
}

/** Salva (ou remove, com planoId null) o mapeamento e aplica em todas as assinaturas com essa descrição. */
export async function aplicarMapeamento(chave: string, planoId: string | null, usuario: string | undefined) {
  if (planoId) {
    await prisma.mapeamentoPlano.upsert({
      where: { chaveDescricao: chave },
      create: { chaveDescricao: chave, planoId, usuario },
      update: { planoId, usuario },
    });
  } else {
    await prisma.mapeamentoPlano.deleteMany({ where: { chaveDescricao: chave } });
  }
  await prisma.assinatura.updateMany({ where: { chaveDescricao: chave }, data: { planoId } });

  const clientes = await prisma.assinatura.findMany({
    where: { chaveDescricao: chave },
    select: { clienteId: true },
    distinct: ["clienteId"],
  });
  for (const c of clientes) await atualizarPlanoDoCliente(c.clienteId);
  return { assinaturas: await prisma.assinatura.count({ where: { chaveDescricao: chave } }), clientes: clientes.length };
}

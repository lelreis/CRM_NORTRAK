// Números do Faturamento: recebido (cobranças pagas), taxas do Asaas (extrato) e despesas lançadas.
import { prisma } from "../lib/prisma.js";
import { FATOR_MENSAL } from "./assinaturas.js";

// ---------- Tipos de taxa do extrato ----------
export const GRUPO_TAXA = {
  COBRANCA: ["PAYMENT_FEE", "PAYMENT_FEE_REVERSAL", "PIX_TRANSACTION_CREDIT_FEE"],
  NOTIFICACAO: ["PAYMENT_MESSAGING_NOTIFICATION_FEE", "PAYMENT_SMS_NOTIFICATION_FEE", "PHONE_CALL_NOTIFICATION_FEE", "INSTANT_TEXT_MESSAGE_FEE"],
} as const;
export type GrupoTaxa = "COBRANCA" | "NOTIFICACAO" | "OUTRAS";

/** É taxa? (o Asaas pode criar tipos novos: tudo que tem "FEE" no nome conta como taxa) */
export const ehTaxa = (tipo: string) => tipo.includes("FEE") || tipo === "CREDIT_BUREAU_REPORT";
export const grupoDaTaxa = (tipo: string): GrupoTaxa =>
  (GRUPO_TAXA.COBRANCA as readonly string[]).includes(tipo) ? "COBRANCA"
  : (GRUPO_TAXA.NOTIFICACAO as readonly string[]).includes(tipo) ? "NOTIFICACAO"
  : "OUTRAS";

// ---------- Datas (horário de Brasília) ----------
const inicioDia = (ymd: string) => new Date(`${ymd}T00:00:00-03:00`);
const fimDia = (ymd: string) => new Date(`${ymd}T23:59:59.999-03:00`);
const ymdSP = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
const mesSP = (d: Date) => ymdSP(d).slice(0, 7);
const DIA = 86_400_000;

type Periodo = { de: string; ate: string };

/**
 * Período de comparação. Começando no dia 1 (ex.: "este mês", "últimos 3 meses"): os mesmos dias
 * deslocados para trás pela mesma quantidade de meses (1 a 27/nov → 1 a 27/out).
 * Senão: o mesmo número de dias imediatamente antes.
 */
function anterior(p: Periodo): Periodo {
  if (p.de.endsWith("-01")) {
    const [a1, m1] = p.de.split("-").map(Number) as [number, number];
    const [a2, m2, d2] = p.ate.split("-").map(Number) as [number, number, number];
    const meses = (a2 - a1) * 12 + (m2 - m1) + 1;
    const desloca = (a: number, m: number, d: number) => {
      const ultimo = new Date(Date.UTC(a, m - 1 - meses + 1, 0)).getUTCDate();
      return new Date(Date.UTC(a, m - 1 - meses, Math.min(d, ultimo))).toISOString().slice(0, 10);
    };
    return { de: desloca(a1, m1, 1), ate: desloca(a2, m2, d2) };
  }
  const dias = Math.round((inicioDia(p.ate).getTime() - inicioDia(p.de).getTime()) / DIA) + 1;
  const ate = new Date(inicioDia(p.de).getTime() - DIA);
  const de = new Date(ate.getTime() - (dias - 1) * DIA);
  return { de: ymdSP(new Date(de.getTime() + 12 * 3600_000)), ate: ymdSP(new Date(ate.getTime() + 12 * 3600_000)) };
}

/** Recebido, taxas e despesas de um período (somas feitas no banco). */
async function totais(p: Periodo) {
  const entre = { gte: inicioDia(p.de), lte: fimDia(p.ate) };
  const [pagas, extrato, despesas] = await Promise.all([
    prisma.cobranca.aggregate({ where: { status: "PAGA", pagaEm: entre }, _sum: { valor: true }, _count: { _all: true } }),
    prisma.lancamentoAsaas.groupBy({ by: ["tipo"], where: { data: entre }, _sum: { valor: true } }),
    prisma.despesa.aggregate({ where: { data: entre }, _sum: { valor: true } }),
  ]);
  const taxas = -extrato.filter((x) => ehTaxa(x.tipo)).reduce((t, x) => t + Number(x._sum.valor ?? 0), 0);
  const bruto = Number(pagas._sum.valor ?? 0);
  const desp = Number(despesas._sum.valor ?? 0);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    bruto: r2(bruto), qtdPagas: pagas._count._all, taxas: r2(taxas), liquido: r2(bruto - taxas),
    despesas: r2(desp), resultado: r2(bruto - taxas - desp), extrato,
  };
}

const variacao = (atual: number, antes: number) => (antes === 0 ? null : Math.round(((atual - antes) / Math.abs(antes)) * 1000) / 10);

/** MRR: assinaturas ativas (convertidas para mensal) + plano dos ativos sem assinatura. */
async function mrr() {
  const MESES = { MENSAL: 1, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12 } as const;
  const [subs, comSub, ativos] = await Promise.all([
    prisma.assinatura.findMany({ where: { removida: false, situacao: "ACTIVE", cliente: { removidoEm: null } }, select: { valor: true, ciclo: true } }),
    prisma.assinatura.findMany({ where: { removida: false }, select: { clienteId: true }, distinct: ["clienteId"] }),
    prisma.cliente.findMany({
      where: { status: { in: ["ATIVO", "INADIMPLENTE"] }, removidoEm: null, cobranca: "ASAAS" },
      select: { id: true, plano: { select: { valor: true, periodicidade: true } } },
    }),
  ]);
  const tem = new Set(comSub.map((x) => x.clienteId));
  return (
    subs.reduce((t, s) => t + Number(s.valor) * (FATOR_MENSAL[s.ciclo] ?? 1), 0) +
    ativos.filter((c) => !tem.has(c.id) && c.plano).reduce((t, c) => t + Number(c.plano!.valor) / MESES[c.plano!.periodicidade], 0)
  );
}

// Cobranças de clientes que ainda estão na base (fora: cancelados e removidos)
const DE_CLIENTES_ATIVOS = { cliente: { removidoEm: null, status: { not: "CANCELADO" as const } } };
const DE_CLIENTES_SAIDOS = { cliente: { OR: [{ removidoEm: { not: null } }, { status: "CANCELADO" as const }] } };

/** Cobranças em atraso, por tempo de atraso (só clientes ativos), e o que ficou de clientes que saíram. */
async function vencidoPorIdade(hoje: Date) {
  const atrasada = (extra: object) => ({
    AND: [{ OR: [{ status: "VENCIDA" as const }, { status: "PENDENTE" as const, vencimento: { lt: hoje } }] }, extra],
  });
  const diasAtras = (n: number) => new Date(hoje.getTime() - n * DIA);
  const faixas = [
    { faixa: "Até 30 dias", desde: diasAtras(30), ate: hoje },
    { faixa: "31 a 90 dias", desde: diasAtras(90), ate: diasAtras(30) },
    { faixa: "91 a 180 dias", desde: diasAtras(180), ate: diasAtras(90) },
    { faixa: "Mais de 180 dias", desde: null, ate: diasAtras(180) },
  ];
  const [porFaixa, saidos] = await Promise.all([
    Promise.all(
      faixas.map((f) =>
        prisma.cobranca.aggregate({
          where: atrasada({ ...DE_CLIENTES_ATIVOS, vencimento: { ...(f.desde ? { gte: f.desde } : {}), lt: f.ate } }),
          _sum: { valor: true },
          _count: { _all: true },
        }),
      ),
    ),
    prisma.cobranca.aggregate({ where: atrasada(DE_CLIENTES_SAIDOS), _sum: { valor: true }, _count: { _all: true } }),
  ]);
  return {
    faixas: faixas.map((f, i) => ({ faixa: f.faixa, valor: Number(porFaixa[i]!._sum.valor ?? 0), qtd: porFaixa[i]!._count._all })),
    saidos: { valor: Number(saidos._sum.valor ?? 0), qtd: saidos._count._all },
  };
}

export async function resumoFaturamento(p: Periodo) {
  const hoje = new Date();
  const entre = { gte: inicioDia(p.de), lte: fimDia(p.ate) };
  const ant = anterior(p);

  const [atual, antes, porMetodo, porCategoria, aReceber, atraso, inad, valorMrr] = await Promise.all([
    totais(p),
    totais(ant),
    prisma.cobranca.groupBy({ by: ["metodo"], where: { status: "PAGA", pagaEm: entre }, _sum: { valor: true }, _count: { _all: true } }),
    prisma.despesa.groupBy({ by: ["categoria"], where: { data: entre }, _sum: { valor: true } }),
    // em aberto e ainda no prazo (todas, não só do período), só de clientes ativos
    prisma.cobranca.aggregate({ where: { status: "PENDENTE", vencimento: { gte: hoje }, ...DE_CLIENTES_ATIVOS }, _sum: { valor: true }, _count: { _all: true } }),
    vencidoPorIdade(hoje),
    // inadimplência do período (clientes ativos): das cobranças que já venceram, quanto não foi pago
    prisma.cobranca.groupBy({
      by: ["status"],
      where: {
        vencimento: { gte: inicioDia(p.de), lte: new Date(Math.min(fimDia(p.ate).getTime(), hoje.getTime())) },
        status: { in: ["PAGA", "VENCIDA", "PENDENTE"] },
        ...DE_CLIENTES_ATIVOS,
      },
      _sum: { valor: true },
    }),
    mrr(),
  ]);
  const vencido = {
    valor: atraso.faixas.reduce((t, f) => t + f.valor, 0),
    qtd: atraso.faixas.reduce((t, f) => t + f.qtd, 0),
  };
  const soma = (s: string) => Number(inad.find((x) => x.status === s)?._sum.valor ?? 0);
  const devido = soma("PAGA") + soma("VENCIDA") + soma("PENDENTE");
  const inadimplencia = devido ? Math.round(((soma("VENCIDA") + soma("PENDENTE")) / devido) * 1000) / 10 : null;

  // taxas por tipo e por grupo
  const taxasPorTipo = atual.extrato
    .filter((x) => ehTaxa(x.tipo))
    .map((x) => ({ tipo: x.tipo, grupo: grupoDaTaxa(x.tipo), valor: -Number(x._sum.valor ?? 0) }))
    .filter((x) => x.valor !== 0)
    .sort((a, b) => b.valor - a.valor);
  const taxasPorGrupo = (["COBRANCA", "NOTIFICACAO", "OUTRAS"] as const).map((g) => ({
    grupo: g,
    valor: taxasPorTipo.filter((x) => x.grupo === g).reduce((t, x) => t + x.valor, 0),
  }));

  // série dos 12 meses até o fim do período
  const fimSerie = fimDia(p.ate);
  const [ano, mes] = p.ate.split("-").map(Number) as [number, number];
  const meses: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(ano, mes - 1 - i, 15));
    meses.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  const inicioSerie = inicioDia(`${meses[0]}-01`);
  const [pagasSerie, extratoSerie, despesasSerie] = await Promise.all([
    prisma.cobranca.findMany({ where: { status: "PAGA", pagaEm: { gte: inicioSerie, lte: fimSerie } }, select: { valor: true, pagaEm: true } }),
    prisma.lancamentoAsaas.findMany({ where: { data: { gte: inicioSerie, lte: fimSerie } }, select: { valor: true, data: true, tipo: true } }),
    prisma.despesa.findMany({ where: { data: { gte: inicioSerie, lte: fimSerie } }, select: { valor: true, data: true } }),
  ]);
  const serie = new Map(meses.map((m) => [m, { mes: m, bruto: 0, taxas: 0, despesas: 0, liquido: 0, resultado: 0 }]));
  for (const c of pagasSerie) { const s = serie.get(mesSP(c.pagaEm!)); if (s) s.bruto += Number(c.valor); }
  for (const l of extratoSerie) { if (!ehTaxa(l.tipo)) continue; const s = serie.get(mesSP(l.data)); if (s) s.taxas -= Number(l.valor); }
  for (const d of despesasSerie) { const s = serie.get(mesSP(d.data)); if (s) s.despesas += Number(d.valor); }
  for (const s of serie.values()) {
    s.bruto = Math.round(s.bruto * 100) / 100;
    s.taxas = Math.round(s.taxas * 100) / 100;
    s.despesas = Math.round(s.despesas * 100) / 100;
    s.liquido = Math.round((s.bruto - s.taxas) * 100) / 100;
    s.resultado = Math.round((s.bruto - s.taxas - s.despesas) * 100) / 100;
  }

  const lancamentos = await prisma.lancamentoAsaas.count();
  return {
    periodo: p,
    periodoAnterior: ant,
    kpis: {
      bruto: atual.bruto,
      qtdPagas: atual.qtdPagas,
      taxas: atual.taxas,
      taxasPercentual: atual.bruto ? Math.round((atual.taxas / atual.bruto) * 1000) / 10 : null,
      liquido: atual.liquido,
      despesas: atual.despesas,
      resultado: atual.resultado,
      ticketMedio: atual.qtdPagas ? atual.bruto / atual.qtdPagas : 0,
      aReceber: Number(aReceber._sum.valor ?? 0),
      qtdAReceber: aReceber._count._all,
      vencido: Math.round(vencido.valor * 100) / 100,
      qtdVencido: vencido.qtd,
      inadimplencia,
      mrr: valorMrr,
      variacao: {
        bruto: variacao(atual.bruto, antes.bruto),
        taxas: variacao(atual.taxas, antes.taxas),
        liquido: variacao(atual.liquido, antes.liquido),
        despesas: variacao(atual.despesas, antes.despesas),
        resultado: variacao(atual.resultado, antes.resultado),
      },
    },
    serie: [...serie.values()],
    porMetodo: porMetodo
      .map((x) => ({ metodo: x.metodo, valor: Number(x._sum.valor ?? 0), qtd: x._count._all }))
      .sort((a, b) => b.valor - a.valor),
    taxasPorGrupo,
    taxasPorTipo,
    despesasPorCategoria: porCategoria
      .map((x) => ({ categoria: x.categoria, valor: Number(x._sum.valor ?? 0) }))
      .sort((a, b) => b.valor - a.valor),
    vencidoPorIdade: atraso.faixas,
    vencidoClientesSaidos: atraso.saidos,
    extratoImportado: lancamentos > 0,
  };
}
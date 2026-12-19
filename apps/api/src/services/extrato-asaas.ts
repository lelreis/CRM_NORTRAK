// Importa o extrato da conta Asaas (/financialTransactions) para o CRM: base das taxas no Faturamento.
// Roda em segundo plano (a primeira vez traz 12 meses e pode levar alguns minutos); a tela acompanha o progresso.
import { prisma } from "../lib/prisma.js";
import { asaas } from "../integrations/index.js";

const DIA = 86_400_000;
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

export type ProgressoExtrato = {
  situacao: "EXECUTANDO" | "CONCLUIDA" | "FALHOU";
  inicio: string;
  fim: string;
  /** total de lançamentos no período, segundo o Asaas */
  total: number | null;
  lidos: number;
  novos: number;
  iniciadaEm: string;
  concluidaEm: string | null;
  erro: string | null;
};

let progresso: ProgressoExtrato | null = null;
let rodando: Promise<ProgressoExtrato> | null = null;
export const progressoExtrato = () => progresso;

async function executar(p: ProgressoExtrato) {
  for (let offset = 0; ; offset += 100) {
    const pg = await asaas.extratoPagina({ inicio: p.inicio, fim: p.fim, offset });
    p.total = pg.totalCount ?? p.total;
    // lançamentos do extrato não mudam: grava só os que ainda não existem (uma consulta por página)
    const ids = pg.data.map((t) => t.id);
    const existentes = new Set(
      (await prisma.lancamentoAsaas.findMany({ where: { asaasId: { in: ids } }, select: { asaasId: true } })).map((x) => x.asaasId),
    );
    const novos = pg.data
      .filter((t) => !existentes.has(t.id))
      .map((t) => ({
        asaasId: t.id,
        data: new Date(`${t.date.slice(0, 10)}T12:00:00-03:00`),
        tipo: t.type,
        valor: Number(t.value),
        descricao: t.description ?? null,
        asaasPaymentId: t.paymentId ?? null,
      }));
    if (novos.length) await prisma.lancamentoAsaas.createMany({ data: novos, skipDuplicates: true });
    p.lidos += pg.data.length;
    p.novos += novos.length;
    if (!pg.hasMore || !pg.data.length) break;
  }
}

/**
 * Importa o extrato. Sem data inicial: continua de 3 dias antes do último lançamento
 * (ou 12 meses atrás na primeira vez). Idempotente: o mesmo lançamento nunca entra duas vezes.
 * Se já estiver rodando, devolve a mesma importação.
 */
export function importarExtrato(desde?: string): Promise<ProgressoExtrato> {
  if (rodando) return rodando;
  rodando = (async () => {
    const p: ProgressoExtrato = {
      situacao: "EXECUTANDO", inicio: "", fim: ymd(new Date()), total: null, lidos: 0, novos: 0,
      iniciadaEm: new Date().toISOString(), concluidaEm: null, erro: null,
    };
    progresso = p;
    try {
      if (desde) p.inicio = desde;
      else {
        const ultimo = await prisma.lancamentoAsaas.findFirst({ orderBy: { data: "desc" }, select: { data: true } });
        const agora = new Date();
        p.inicio = ultimo
          ? ymd(new Date(ultimo.data.getTime() - 3 * DIA))
          : ymd(new Date(agora.getFullYear() - 1, agora.getMonth(), 1));
      }
      await executar(p);
      p.situacao = "CONCLUIDA";
      return p;
    } catch (e) {
      p.situacao = "FALHOU";
      p.erro = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      p.concluidaEm = new Date().toISOString();
      rodando = null;
    }
  })();
  return rodando;
}

let agendado: NodeJS.Timeout | null = null;
/** Depois de um pagamento confirmado (webhook): importa o extrato recente em 1 minuto (junta vários avisos). */
export function agendarImportacaoExtrato() {
  if (agendado) return;
  agendado = setTimeout(() => {
    agendado = null;
    importarExtrato().catch(() => {});
  }, 60_000);
  agendado.unref();
}

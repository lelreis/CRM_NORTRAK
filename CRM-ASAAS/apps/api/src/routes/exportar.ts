// Exportação para Excel (.xlsx). Só administradores: as planilhas têm dados pessoais (LGPD).
// Cada exportação respeita os filtros da tela e fica registrada na auditoria.
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { auditar } from "../lib/auditoria.js";
import { somenteAdmin } from "../auth/plugin.js";
import { soDigitos } from "../lib/documento.js";
import { ORIGENS } from "../lib/opcoes-cliente.js";
import { gerarXlsx, type Planilha } from "../lib/xlsx.js";
import { ehTaxa, resumoFaturamento } from "../services/faturamento.js";

const LIMITE = 100_000; // linhas por aba

const STATUS_CLIENTE: Record<string, string> = {
  AGUARDANDO_PAGAMENTO: "Aguardando pagamento", ATIVO: "Ativo", INADIMPLENTE: "Inadimplente", CANCELADO: "Cancelado",
};
const STATUS_COBRANCA: Record<string, string> = {
  PENDENTE: "Pendente", PAGA: "Paga", VENCIDA: "Vencida", CANCELADA: "Cancelada", ESTORNADA: "Estornada",
};
const METODO: Record<string, string> = { PIX: "Pix", BOLETO: "Boleto", CARTAO_CREDITO: "Cartão de crédito", INDEFINIDO: "Cliente escolhe" };
const GRUPO_TAXA: Record<string, string> = { COBRANCA: "Taxas de cobrança", NOTIFICACAO: "Notificações", OUTRAS: "Outras taxas" };
const TIPO_EXTRATO: Record<string, string> = {
  PAYMENT_RECEIVED: "Cobrança recebida", PAYMENT_FEE: "Taxa da cobrança", PAYMENT_FEE_REVERSAL: "Estorno de taxa de cobrança",
  PIX_TRANSACTION_CREDIT_FEE: "Taxa de Pix recebido", PAYMENT_MESSAGING_NOTIFICATION_FEE: "Mensageria da fatura",
  PAYMENT_SMS_NOTIFICATION_FEE: "Notificação por SMS", PHONE_CALL_NOTIFICATION_FEE: "Notificação por voz",
  INSTANT_TEXT_MESSAGE_FEE: "Notificação por WhatsApp", TRANSFER: "Transferência", TRANSFER_FEE: "Taxa de transferência",
  PAYMENT_REVERSAL: "Estorno de cobrança", CHARGEBACK: "Chargeback", RECEIVABLE_ANTICIPATION_FEE: "Taxa de antecipação",
  PIX_TRANSACTION_CREDIT: "Pix recebido", PIX_TRANSACTION_DEBIT: "Pix enviado", BILL_PAYMENT: "Pagamento de conta",
};

const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const inicioDia = (ymd: string) => new Date(`${ymd}T00:00:00-03:00`);
const fimDia = (ymd: string) => new Date(`${ymd}T23:59:59.999-03:00`);
const cpfFmt = (v: string | null) =>
  !v ? "" : v.length === 11 ? v.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : v.length === 14 ? v.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : v;
const telFmt = (v: string | null) =>
  !v ? "" : v.length === 11 ? v.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3") : v.length === 10 ? v.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3") : v;

function enviar(reply: FastifyReply, arquivo: string, planilhas: Planilha[]) {
  const buf = gerarXlsx(planilhas);
  return reply
    .header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    .header("Content-Disposition", `attachment; filename="${arquivo}-${hojeSP()}.xlsx"`)
    .header("Cache-Control", "no-store")
    .send(buf);
}

export async function exportarRoutes(app: FastifyInstance) {
  app.addHook("preHandler", somenteAdmin);

  // ---------- Clientes ----------
  app.get("/exportar/clientes", async (req, reply) => {
    const f = z
      .object({
        busca: z.string().trim().optional(),
        status: z.enum(["AGUARDANDO_PAGAMENTO", "ATIVO", "INADIMPLENTE", "CANCELADO"]).optional(),
        origem: z.enum(ORIGENS).optional(),
        removidos: z.enum(["0", "1"]).default("0"),
      })
      .parse(req.query);
    const where: Prisma.ClienteWhereInput = { status: f.status, origem: f.origem, removidoEm: f.removidos === "1" ? { not: null } : null };
    if (f.busca) {
      const dig = soDigitos(f.busca);
      where.OR = [
        { nome: { contains: f.busca } }, { email: { contains: f.busca } },
        ...(dig.length >= 3 ? [{ cpfCnpj: { contains: dig } }] : []),
      ];
    }
    const clientes = await prisma.cliente.findMany({
      where,
      include: {
        plano: { select: { nome: true, valor: true, produto: { select: { nome: true } } } },
        assinaturas: { where: { removida: false, situacao: "ACTIVE" }, select: { valor: true } },
      },
      orderBy: { nome: "asc" },
      take: LIMITE,
    });

    const planilhas: Planilha[] = [
      {
        nome: "Clientes",
        colunas: [
          { titulo: "Nome", largura: 34 }, { titulo: "CPF/CNPJ", largura: 20 }, { titulo: "E-mail", largura: 30 },
          { titulo: "Celular", largura: 17 }, { titulo: "Telefone", largura: 16 }, { titulo: "Status", largura: 20 },
          { titulo: "Origem", largura: 20 }, { titulo: "Vendedor", largura: 22 }, { titulo: "Produto", largura: 16 }, { titulo: "Plano", largura: 22 },
          { titulo: "Mensalidade (assinaturas ativas)", tipo: "moeda", largura: 18 },
          { titulo: "CEP", largura: 11 }, { titulo: "Endereço", largura: 32 }, { titulo: "Número", largura: 9 },
          { titulo: "Complemento", largura: 16 }, { titulo: "Bairro", largura: 18 }, { titulo: "Cidade", largura: 18 }, { titulo: "UF", largura: 6 },
          { titulo: "Grupo no Asaas", largura: 22 }, { titulo: "Cliente desde", tipo: "data", largura: 13 },
          { titulo: "1º pagamento em", tipo: "data", largura: 15 }, { titulo: "Cancelado em", tipo: "data", largura: 13 },
          { titulo: "Motivo do cancelamento", largura: 26 }, { titulo: "Detalhe do cancelamento", largura: 34 }, { titulo: "Cancelado por", largura: 26 },
          { titulo: "Removido em", tipo: "data", largura: 13 }, { titulo: "ID no Asaas", largura: 22 }, { titulo: "Observações", largura: 40 },
        ],
        linhas: clientes.map((c) => [
          c.nome, cpfFmt(c.cpfCnpj), c.email, telFmt(c.celular), telFmt(c.telefone), STATUS_CLIENTE[c.status] ?? c.status,
          c.origem, c.vendedor, c.plano?.produto.nome, c.plano?.nome,
          c.assinaturas.length ? c.assinaturas.reduce((t, a) => t + Number(a.valor), 0) : null,
          c.cep, c.endereco, c.numero, c.complemento, c.bairro, c.cidade, c.uf,
          c.grupoAsaas, c.createdAt, c.ativadoEm, c.canceladoEm,
          c.motivoCancelamento, c.detalheCancelamento, c.canceladoPor, c.removidoEm, c.asaasCustomerId, c.observacoes,
        ]),
      },
    ];
    await auditar(req, "exportar.clientes", "Cliente", "*", { filtros: f, linhas: clientes.length });
    return enviar(reply, "clientes", planilhas);
  });

  // ---------- Cobranças ----------
  app.get("/exportar/cobrancas", async (req, reply) => {
    const f = z
      .object({
        status: z.enum(["PENDENTE", "PAGA", "VENCIDA", "CANCELADA", "ESTORNADA"]).optional(),
        de: z.iso.date().optional(),
        ate: z.iso.date().optional(),
        busca: z.string().trim().optional(),
      })
      .parse(req.query);
    const where: Prisma.CobrancaWhereInput = {
      status: f.status,
      vencimento: { ...(f.de ? { gte: inicioDia(f.de) } : {}), ...(f.ate ? { lte: fimDia(f.ate) } : {}) },
      ...(f.busca ? { cliente: { nome: { contains: f.busca } } } : {}),
    };
    const lista = await prisma.cobranca.findMany({
      where,
      include: { cliente: { select: { nome: true, cpfCnpj: true, email: true, origem: true } } },
      orderBy: [{ vencimento: "desc" }, { id: "asc" }],
      take: LIMITE,
    });
    await auditar(req, "exportar.cobrancas", "Cobranca", "*", { filtros: f, linhas: lista.length });
    return enviar(reply, "cobrancas", [
      {
        nome: "Cobranças",
        colunas: [
          { titulo: "Cliente", largura: 34 }, { titulo: "CPF/CNPJ", largura: 20 }, { titulo: "E-mail", largura: 30 },
          { titulo: "Origem", largura: 20 }, { titulo: "Descrição", largura: 36 }, { titulo: "Valor", tipo: "moeda", largura: 14 },
          { titulo: "Forma de pagamento", largura: 18 }, { titulo: "Status", largura: 12 }, { titulo: "Vencimento", tipo: "data", largura: 13 },
          { titulo: "Pago em", tipo: "data", largura: 13 }, { titulo: "Parcela", tipo: "numero", largura: 9 },
          { titulo: "Tipo", largura: 12 }, { titulo: "Fatura aberta em", tipo: "dataHora", largura: 17 },
          { titulo: "Boleto aberto em", tipo: "dataHora", largura: 17 }, { titulo: "Link da fatura", largura: 40 }, { titulo: "ID no Asaas", largura: 22 },
        ],
        linhas: lista.map((c) => [
          c.cliente.nome, cpfFmt(c.cliente.cpfCnpj), c.cliente.email, c.cliente.origem, c.descricao, Number(c.valor),
          METODO[c.metodo] ?? c.metodo, STATUS_COBRANCA[c.status] ?? c.status, c.vencimento, c.pagaEm, c.parcela,
          c.asaasAssinaturaId ? "Assinatura" : c.asaasParcelamentoId ? "Parcelamento" : "Avulsa",
          c.faturaVistaEm, c.boletoVistoEm, c.linkFatura, c.asaasPaymentId,
        ]),
      },
    ]);
  });

  // ---------- Faturamento (pasta completa do período) ----------
  app.get("/exportar/faturamento", async (req, reply) => {
    const q = z.object({ de: z.iso.date().optional(), ate: z.iso.date().optional() }).parse(req.query);
    const ate = q.ate ?? hojeSP();
    const p = { de: q.de ?? `${ate.slice(0, 7)}-01`, ate };
    if (p.de > p.ate) return reply.code(400).send({ erro: "A data inicial deve ser antes da final." });
    const entre = { gte: inicioDia(p.de), lte: fimDia(p.ate) };

    const [r, pagas, despesas, extrato] = await Promise.all([
      resumoFaturamento(p),
      prisma.cobranca.findMany({
        where: { status: "PAGA", pagaEm: entre },
        include: { cliente: { select: { nome: true, cpfCnpj: true, origem: true } } },
        orderBy: { pagaEm: "asc" },
        take: LIMITE,
      }),
      prisma.despesa.findMany({ where: { data: entre }, orderBy: { data: "asc" }, take: LIMITE }),
      prisma.lancamentoAsaas.findMany({ where: { data: entre }, orderBy: [{ data: "asc" }, { asaasId: "asc" }], take: LIMITE }),
    ]);
    const k = r.kpis;
    const fmtDia = (s: string) => s.split("-").reverse().join("/");

    const planilhas: Planilha[] = [
      {
        nome: "Resumo",
        colunas: [{ titulo: "Indicador", largura: 40 }, { titulo: "Valor", tipo: "moeda", largura: 18 }, { titulo: "Observação", largura: 46 }],
        linhas: [
          ["Período", null, `${fmtDia(p.de)} a ${fmtDia(p.ate)}`],
          ["Recebido bruto", k.bruto, `${k.qtdPagas} cobranças pagas`],
          ["Taxas do Asaas", k.taxas, k.taxasPercentual != null ? `${k.taxasPercentual}% do bruto` : ""],
          ["Recebido líquido", k.liquido, "bruto − taxas"],
          ["Despesas", k.despesas, "lançadas no CRM"],
          ["Resultado", k.resultado, "líquido − despesas"],
          ["A receber (no prazo)", k.aReceber, `${k.qtdAReceber} cobranças em aberto · clientes ativos`],
          ["Vencido", k.vencido, `${k.qtdVencido} cobranças em atraso · clientes ativos`],
          ["MRR (hoje)", k.mrr, "receita recorrente mensal"],
          ["Ticket médio", k.ticketMedio, "por cobrança paga"],
          ["Inadimplência do período (%)", null, k.inadimplencia != null ? `${k.inadimplencia}%` : "—"],
          ...r.vencidoPorIdade.map((v) => [`Vencido · ${v.faixa}`, v.valor, `${v.qtd} cobranças`] as const),
          ["Vencido de clientes cancelados/removidos", r.vencidoClientesSaidos.valor, `${r.vencidoClientesSaidos.qtd} cobranças (fora dos indicadores)`],
        ].map((l) => [...l]),
      },
      {
        nome: "Mês a mês",
        colunas: [
          { titulo: "Mês", largura: 12 }, { titulo: "Recebido bruto", tipo: "moeda" }, { titulo: "Taxas Asaas", tipo: "moeda" },
          { titulo: "Recebido líquido", tipo: "moeda" }, { titulo: "Despesas", tipo: "moeda" }, { titulo: "Resultado", tipo: "moeda" },
        ],
        linhas: r.serie.map((m) => [`${m.mes.slice(5)}/${m.mes.slice(0, 4)}`, m.bruto, m.taxas, m.liquido, m.despesas, m.resultado]),
      },
      {
        nome: "Recebimentos",
        colunas: [
          { titulo: "Pago em", tipo: "data", largura: 13 }, { titulo: "Cliente", largura: 34 }, { titulo: "CPF/CNPJ", largura: 20 },
          { titulo: "Origem", largura: 20 }, { titulo: "Descrição", largura: 36 }, { titulo: "Forma de pagamento", largura: 18 },
          { titulo: "Valor", tipo: "moeda", largura: 14 }, { titulo: "Vencimento", tipo: "data", largura: 13 }, { titulo: "ID no Asaas", largura: 22 },
        ],
        linhas: pagas.map((c) => [
          c.pagaEm, c.cliente.nome, cpfFmt(c.cliente.cpfCnpj), c.cliente.origem, c.descricao, METODO[c.metodo] ?? c.metodo,
          Number(c.valor), c.vencimento, c.asaasPaymentId,
        ]),
      },
      {
        nome: "Taxas por tipo",
        colunas: [{ titulo: "Grupo", largura: 20 }, { titulo: "Tipo", largura: 36 }, { titulo: "Código Asaas", largura: 36 }, { titulo: "Valor", tipo: "moeda", largura: 14 }],
        linhas: r.taxasPorTipo.map((t) => [GRUPO_TAXA[t.grupo], TIPO_EXTRATO[t.tipo] ?? t.tipo, t.tipo, t.valor]),
      },
      {
        nome: "Recebido por forma",
        colunas: [{ titulo: "Forma de pagamento", largura: 20 }, { titulo: "Cobranças pagas", tipo: "numero", largura: 16 }, { titulo: "Valor", tipo: "moeda", largura: 16 }],
        linhas: r.porMetodo.map((m) => [METODO[m.metodo] ?? m.metodo, m.qtd, m.valor]),
      },
      {
        nome: "Despesas",
        colunas: [
          { titulo: "Data", tipo: "data", largura: 13 }, { titulo: "Descrição", largura: 34 }, { titulo: "Categoria", largura: 22 },
          { titulo: "Valor", tipo: "moeda", largura: 14 }, { titulo: "Repete todo mês", largura: 15 }, { titulo: "Observação", largura: 40 },
          { titulo: "Lançada por", largura: 28 },
        ],
        linhas: despesas.map((d) => [d.data, d.descricao, d.categoria, Number(d.valor), d.recorrencia ? "Sim" : "Não", d.observacao, d.usuario]),
      },
      {
        nome: "Extrato Asaas",
        colunas: [
          { titulo: "Data", tipo: "data", largura: 13 }, { titulo: "Lançamento", largura: 32 }, { titulo: "Código Asaas", largura: 34 },
          { titulo: "É taxa?", largura: 9 }, { titulo: "Descrição", largura: 44 }, { titulo: "Valor", tipo: "moeda", largura: 14 },
          { titulo: "ID da cobrança", largura: 22 },
        ],
        linhas: extrato.map((l) => [
          l.data, TIPO_EXTRATO[l.tipo] ?? l.tipo, l.tipo, ehTaxa(l.tipo) ? "Sim" : "Não", l.descricao, Number(l.valor), l.asaasPaymentId,
        ]),
      },
    ];
    await auditar(req, "exportar.faturamento", "Faturamento", "*", { periodo: p });
    return enviar(reply, `faturamento-${p.de}-a-${p.ate}`, planilhas);
  });
}

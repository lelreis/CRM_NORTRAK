import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { metaPagina, paginacaoQuery, skipTake } from "../lib/paginacao.js";
import { somenteAdmin } from "../auth/plugin.js";
import { auditar } from "../lib/auditoria.js";
import { iniciarSincronizacao } from "../services/sincronizacao-asaas.js";
import { atualizarVisualizacoes, cancelarCobranca, criarCobranca, editarCobranca, estornarCobranca } from "../services/gestao-cobrancas.js";
import { encargos, hojeSP, numero } from "./assinaturas.js";

const cobrancaBase = z.object({
  descricao: z.string().trim().min(3, "Informe a descrição (aparece na fatura do cliente)").max(500, "Descrição: máximo de 500 caracteres"),
  valor: numero("Valor inválido").pipe(z.number().positive("Informe o valor").max(100_000)),
  metodo: z.enum(["PIX", "BOLETO", "CARTAO_CREDITO", "INDEFINIDO"], { error: "Escolha a forma de pagamento" }),
  vencimento: z.iso.date("Data de vencimento inválida").refine((d) => d >= hojeSP(), "O vencimento não pode ser no passado"),
  encargos: encargos.nullable().optional(),
});

const novaCobranca = cobrancaBase
  .extend({
    parcelas: z.coerce.number().int().min(1).max(60, "Máximo de 60 parcelas"),
    valorDe: z.enum(["total", "parcela"]).default("total"),
  })
  .refine((d) => d.parcelas === 1 || d.metodo !== "CARTAO_CREDITO" || d.parcelas <= 21, {
    message: "No cartão de crédito o máximo é 21 parcelas (12 para bandeiras que não sejam Visa/Mastercard).",
  });

const filtro = z.object({
  status: z.enum(["PENDENTE", "PAGA", "VENCIDA", "ESTORNADA", "CANCELADA"]).optional(),
  de: z.iso.date().optional(),
  ate: z.iso.date().optional(),
  busca: z.string().trim().max(100).optional(),
  ...paginacaoQuery,
});

export async function cobrancaRoutes(app: FastifyInstance) {
  app.get("/cobrancas", async (req) => {
    const { status, de, ate, busca, pagina, porPagina } = filtro.parse(req.query);
    const vencimento = {
      ...(de ? { gte: new Date(`${de}T00:00:00-03:00`) } : {}),
      ...(ate ? { lte: new Date(`${ate}T23:59:59-03:00`) } : {}),
    };
    // filtro base (período + busca por cliente). Os cards de resumo usam este filtro;
    // a tabela usa também o status escolhido.
    const base: Prisma.CobrancaWhereInput = {
      vencimento,
      ...(busca ? { cliente: { nome: { contains: busca } } } : {}),
    };
    const where: Prisma.CobrancaWhereInput = { ...base, status };

    const [lista, total, porStatus, porMetodo] = await Promise.all([
      prisma.cobranca.findMany({
        where,
        select: {
          id: true, valor: true, metodo: true, status: true, vencimento: true, pagaEm: true, linkFatura: true,
          faturaVistaEm: true, boletoVistoEm: true,
          cliente: { select: { id: true, nome: true } },
        },
        orderBy: [{ vencimento: "desc" }, { id: "asc" }],
        ...skipTake(pagina, porPagina),
      }),
      prisma.cobranca.count({ where }),
      // somas e contagens feitas pelo banco, sem trazer as linhas
      prisma.cobranca.groupBy({ by: ["status"], where: base, _sum: { valor: true }, _count: { _all: true } }),
      prisma.cobranca.groupBy({ by: ["metodo"], where: base, _count: { _all: true } }),
    ]);

    const st = (s: string) => porStatus.find((x) => x.status === s);
    const soma = (s: string) => Number(st(s)?._sum.valor ?? 0);
    const qtd = (s: string) => st(s)?._count._all ?? 0;
    const met = (m: string) => porMetodo.find((x) => x.metodo === m)?._count._all ?? 0;

    return {
      ...metaPagina(pagina, porPagina, total),
      resumo: {
        recebido: soma("PAGA"),
        qtdPagas: qtd("PAGA"),
        pendente: soma("PENDENTE") + soma("VENCIDA"),
        qtdPendentes: qtd("PENDENTE") + qtd("VENCIDA"),
        total: porStatus.reduce((t, x) => t + Number(x._sum.valor ?? 0), 0),
        qtdTotal: porStatus.reduce((t, x) => t + x._count._all, 0),
        porMetodo: { PIX: met("PIX"), CARTAO_CREDITO: met("CARTAO_CREDITO"), BOLETO: met("BOLETO"), INDEFINIDO: met("INDEFINIDO") },
      },
      cobrancas: lista.map((c) => ({
        id: c.id,
        cliente: c.cliente.nome,
        clienteId: c.cliente.id,
        valor: Number(c.valor),
        metodo: c.metodo,
        status: c.status,
        vencimento: c.vencimento,
        pagaEm: c.pagaEm,
        linkFatura: c.linkFatura,
        faturaVistaEm: c.faturaVistaEm,
        boletoVistoEm: c.boletoVistoEm,
      })),
    };
  });

  // ---------- POST nova cobrança avulsa (ou parcelada) no Asaas ----------
  app.post<{ Params: { id: string } }>("/clientes/:id/cobrancas", async (req, reply) => {
    const d = novaCobranca.parse(req.body);
    const r = await criarCobranca(req.params.id, d);
    await auditar(req, "cobranca.criar", "Cliente", req.params.id, {
      valor: d.valor, valorDe: d.valorDe, parcelas: d.parcelas, metodo: d.metodo, parcelamentoId: r.parcelamentoId,
      asaasPaymentIds: r.cobrancas.map((c) => c.id),
    });
    return reply.code(201).send(r);
  });

  // ---------- PUT editar (pendente/vencida) ----------
  app.put<{ Params: { id: string } }>("/cobrancas/:id", async (req) => {
    const d = cobrancaBase.parse(req.body);
    const r = await editarCobranca(req.params.id, d);
    await auditar(req, "cobranca.editar", "Cobranca", req.params.id, { valor: d.valor, vencimento: d.vencimento, metodo: d.metodo });
    return r;
  });

  // ---------- DELETE cancelar (somente admin) ----------
  app.delete<{ Params: { id: string }; Querystring: { parcelamento?: string } }>(
    "/cobrancas/:id",
    { preHandler: somenteAdmin },
    async (req) => {
      const todo = req.query.parcelamento === "1";
      const r = await cancelarCobranca(req.params.id, todo);
      await auditar(req, todo ? "cobranca.cancelar-parcelamento" : "cobranca.cancelar", "Cobranca", req.params.id, { canceladas: r.canceladas });
      return r;
    },
  );

  // ---------- POST estornar cobrança paga (somente admin) ----------
  app.post<{ Params: { id: string } }>("/cobrancas/:id/estornar", { preHandler: somenteAdmin }, async (req) => {
    const { motivo } = z.object({ motivo: z.string().trim().max(200).optional() }).parse(req.body ?? {});
    const r = await estornarCobranca(req.params.id, motivo);
    await auditar(req, "cobranca.estornar", "Cobranca", req.params.id, { motivo });
    return r;
  });

  // Consulta no Asaas se o cliente já abriu a fatura/boleto das cobranças em aberto (usado ao abrir a ficha)
  app.post<{ Params: { id: string } }>("/clientes/:id/visualizacoes", async (req) => atualizarVisualizacoes(req.params.id));

  // Botão "Sincronizar" da tela de Cobranças: dispara a sincronização completa Asaas → CRM
  app.post("/cobrancas/sincronizar", { preHandler: somenteAdmin }, async (req, reply) => {
    const r = iniciarSincronizacao(req.usuario?.email);
    return reply.code(r.jaRodando ? 200 : 202).send(r);
  });
}

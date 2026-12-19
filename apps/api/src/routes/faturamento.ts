import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { auditar } from "../lib/auditoria.js";
import { metaPagina, paginacaoQuery, skipTake } from "../lib/paginacao.js";
import { somenteAdmin } from "../auth/plugin.js";
import { GRUPO_TAXA, ehTaxa, grupoDaTaxa, resumoFaturamento } from "../services/faturamento.js";
import { importarExtrato, progressoExtrato } from "../services/extrato-asaas.js";
import { numero } from "./assinaturas.js";

const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const inicioDia = (ymd: string) => new Date(`${ymd}T00:00:00-03:00`);
const fimDia = (ymd: string) => new Date(`${ymd}T23:59:59.999-03:00`);

/** Período padrão: do dia 1 do mês atual até hoje. */
const periodo = z
  .object({ de: z.iso.date().optional(), ate: z.iso.date().optional() })
  .transform((p) => {
    const ate = p.ate ?? hojeSP();
    return { de: p.de ?? `${ate.slice(0, 7)}-01`, ate };
  })
  .refine((p) => p.de <= p.ate, "A data inicial deve ser antes da final.");

const despesaBody = z.object({
  descricao: z.string().trim().min(2, "Informe a descrição").max(150),
  categoria: z.string().trim().min(2, "Informe a categoria").max(60),
  valor: numero("Valor inválido").pipe(z.number().positive("Valor deve ser maior que zero").max(10_000_000)),
  data: z.iso.date("Data inválida"),
  observacao: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(1000).nullable()).optional(),
});

const serializar = <T extends { valor: unknown }>(d: T) => ({ ...d, valor: Number(d.valor) });

export async function faturamentoRoutes(app: FastifyInstance) {
  // tudo aqui é só para administradores
  app.addHook("preHandler", somenteAdmin);

  // ---------- Indicadores e gráficos ----------
  app.get("/faturamento", async (req) => {
    const p = periodo.parse(req.query);
    return { ...(await resumoFaturamento(p)), importacao: progressoExtrato() };
  });

  // Busca no Asaas os lançamentos novos do extrato (taxas), em segundo plano.
  // "desde" reimporta a partir de uma data. Acompanhe pelo GET abaixo.
  app.post("/faturamento/atualizar", async (req, reply) => {
    const { desde } = z.object({ desde: z.iso.date().optional() }).parse(req.body ?? {});
    const jaRodando = progressoExtrato()?.situacao === "EXECUTANDO";
    importarExtrato(desde).catch((e) => req.log.error({ e }, "falha ao importar extrato do Asaas"));
    return reply.code(jaRodando ? 200 : 202).send({ jaRodando, progresso: progressoExtrato() });
  });
  app.get("/faturamento/atualizar", async () => ({ progresso: progressoExtrato() }));

  // ---------- Extrato do Asaas ----------
  app.get("/faturamento/extrato", async (req) => {
    const f = z
      .object({ de: z.iso.date().optional(), ate: z.iso.date().optional(), grupo: z.enum(["TODOS", "TAXAS", "COBRANCA", "NOTIFICACAO", "OUTRAS"]).default("TODOS"), ...paginacaoQuery })
      .parse(req.query);
    const ate = f.ate ?? hojeSP();
    const de = f.de ?? `${ate.slice(0, 7)}-01`;
    const where: Prisma.LancamentoAsaasWhereInput = { data: { gte: inicioDia(de), lte: fimDia(ate) } };
    if (f.grupo === "COBRANCA") where.tipo = { in: [...GRUPO_TAXA.COBRANCA] };
    else if (f.grupo === "NOTIFICACAO") where.tipo = { in: [...GRUPO_TAXA.NOTIFICACAO] };
    else if (f.grupo === "TAXAS" || f.grupo === "OUTRAS") {
      where.OR = [{ tipo: { contains: "FEE" } }, { tipo: "CREDIT_BUREAU_REPORT" }];
      if (f.grupo === "OUTRAS") where.tipo = { notIn: [...GRUPO_TAXA.COBRANCA, ...GRUPO_TAXA.NOTIFICACAO] };
    }
    const [lista, total] = await Promise.all([
      prisma.lancamentoAsaas.findMany({ where, orderBy: [{ data: "desc" }, { asaasId: "desc" }], ...skipTake(f.pagina, f.porPagina) }),
      prisma.lancamentoAsaas.count({ where }),
    ]);
    // nome do cliente quando o lançamento é de uma cobrança conhecida
    const ids = lista.map((l) => l.asaasPaymentId).filter((x): x is string => !!x);
    const cobrancas = ids.length
      ? await prisma.cobranca.findMany({ where: { asaasPaymentId: { in: ids } }, select: { asaasPaymentId: true, cliente: { select: { id: true, nome: true } } } })
      : [];
    return {
      ...metaPagina(f.pagina, f.porPagina, total),
      lancamentos: lista.map((l) => {
        const cb = cobrancas.find((c) => c.asaasPaymentId === l.asaasPaymentId);
        return {
          id: l.id,
          data: l.data,
          tipo: l.tipo,
          grupo: ehTaxa(l.tipo) ? grupoDaTaxa(l.tipo) : null,
          valor: Number(l.valor),
          descricao: l.descricao,
          cliente: cb?.cliente.nome ?? null,
          clienteId: cb?.cliente.id ?? null,
        };
      }),
    };
  });

  // ---------- Despesas ----------
  app.get("/despesas", async (req) => {
    const f = z
      .object({ de: z.iso.date().optional(), ate: z.iso.date().optional(), categoria: z.string().trim().max(60).optional(), ...paginacaoQuery })
      .parse(req.query);
    const ate = f.ate ?? hojeSP();
    const de = f.de ?? `${ate.slice(0, 7)}-01`;
    const where: Prisma.DespesaWhereInput = { data: { gte: inicioDia(de), lte: fimDia(ate) }, ...(f.categoria ? { categoria: f.categoria } : {}) };
    const [lista, total, soma, categorias] = await Promise.all([
      prisma.despesa.findMany({ where, orderBy: [{ data: "desc" }, { createdAt: "desc" }], ...skipTake(f.pagina, f.porPagina) }),
      prisma.despesa.count({ where }),
      prisma.despesa.aggregate({ where, _sum: { valor: true } }),
      prisma.despesa.findMany({ select: { categoria: true }, distinct: ["categoria"], orderBy: { categoria: "asc" } }),
    ]);
    return {
      ...metaPagina(f.pagina, f.porPagina, total),
      soma: Number(soma._sum.valor ?? 0),
      categorias: categorias.map((c) => c.categoria),
      despesas: lista.map(serializar),
    };
  });

  app.post("/despesas", async (req, reply) => {
    const d = despesaBody.extend({ repetirMeses: z.coerce.number().int().min(1).max(36).default(1) }).parse(req.body);
    const recorrencia = d.repetirMeses > 1 ? randomUUID() : null;
    const [ano, mes, dia] = d.data.split("-").map(Number) as [number, number, number];
    const criadas = [];
    for (let i = 0; i < d.repetirMeses; i++) {
      // mesmo dia nos meses seguintes (ou o último dia, em meses mais curtos)
      const ultimoDia = new Date(Date.UTC(ano, mes - 1 + i + 1, 0)).getUTCDate();
      const dt = new Date(Date.UTC(ano, mes - 1 + i, Math.min(dia, ultimoDia)));
      const ymd = dt.toISOString().slice(0, 10);
      criadas.push(
        await prisma.despesa.create({
          data: {
            descricao: d.descricao, categoria: d.categoria, valor: d.valor, observacao: d.observacao ?? null,
            data: new Date(`${ymd}T12:00:00-03:00`), recorrencia, usuario: req.usuario?.email,
          },
        }),
      );
    }
    await auditar(req, "despesa.criar", "Despesa", criadas[0]!.id, { valor: d.valor, meses: d.repetirMeses, categoria: d.categoria });
    return reply.code(201).send({ criadas: criadas.length });
  });

  app.put<{ Params: { id: string } }>("/despesas/:id", async (req, reply) => {
    const d = despesaBody.parse(req.body);
    const atual = await prisma.despesa.findUnique({ where: { id: req.params.id } });
    if (!atual) return reply.code(404).send({ erro: "Despesa não encontrada." });
    const r = await prisma.despesa.update({
      where: { id: atual.id },
      data: { ...d, observacao: d.observacao ?? null, data: new Date(`${d.data}T12:00:00-03:00`), usuario: req.usuario?.email },
    });
    await auditar(req, "despesa.editar", "Despesa", r.id, { valor: d.valor });
    return serializar(r);
  });

  // ?futuras=1 apaga também as próximas da mesma recorrência
  app.delete<{ Params: { id: string }; Querystring: { futuras?: string } }>("/despesas/:id", async (req, reply) => {
    const atual = await prisma.despesa.findUnique({ where: { id: req.params.id } });
    if (!atual) return reply.code(404).send({ erro: "Despesa não encontrada." });
    const r =
      req.query.futuras === "1" && atual.recorrencia
        ? await prisma.despesa.deleteMany({ where: { recorrencia: atual.recorrencia, data: { gte: atual.data } } })
        : await prisma.despesa.deleteMany({ where: { id: atual.id } });
    await auditar(req, "despesa.excluir", "Despesa", atual.id, { excluidas: r.count });
    return { excluidas: r.count };
  });
}

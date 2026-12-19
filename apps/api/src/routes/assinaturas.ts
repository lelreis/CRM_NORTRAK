import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { auditar } from "../lib/auditoria.js";
import { somenteAdmin } from "../auth/plugin.js";
import {
  cancelarAssinatura,
  criarAssinatura,
  editarAssinatura,
  lerPadroes,
  linkPagamento,
  mudarSituacao,
  salvarPadroes,
} from "../services/gestao-assinaturas.js";

// ---------- Validação ----------

/** Aceita 99.9, "99.90" ou "99,90". */
export const numero = (msg: string) =>
  z.preprocess(
    (v) =>
      typeof v !== "string" ? v
      : v.trim() === "" ? undefined
      : v.includes(",") ? Number(v.replace(/\./g, "").replace(",", "."))
      : Number(v),
    z.number({ error: msg }).finite(msg),
  );

export const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export const encargos = z.object({
  // limites do Código de Defesa do Consumidor: multa até 2% e juros até 1% ao mês
  multa: numero("Multa inválida").pipe(z.number().min(0).max(2, "A multa pode ser de no máximo 2%")),
  juros: numero("Juros inválidos").pipe(z.number().min(0).max(1, "Os juros podem ser de no máximo 1% ao mês")),
  desconto: numero("Desconto inválido").pipe(z.number().min(0).max(50, "Desconto máximo de 50%")),
  descontoDias: z.coerce.number().int().min(0).max(30, "Desconto: no máximo 30 dias antes do vencimento"),
});

const opcional = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === "" ? null : v), s.nullable()).optional();

const assinaturaBody = z.object({
  planoId: z.uuid("Selecione um plano"),
  valor: numero("Valor inválido").pipe(z.number().min(5, "O Asaas exige valor mínimo de R$ 5,00").max(100_000)),
  metodo: z.enum(["PIX", "BOLETO", "CARTAO_CREDITO", "INDEFINIDO"], { error: "Escolha a forma de pagamento" }),
  ciclo: z.enum(["WEEKLY", "BIWEEKLY", "MONTHLY", "BIMONTHLY", "QUARTERLY", "SEMIANNUALLY", "YEARLY"], { error: "Escolha o ciclo" }),
  proximoVencimento: z.iso.date("Data de vencimento inválida").refine((d) => d >= hojeSP(), "O vencimento não pode ser no passado"),
  descricao: opcional(z.string().trim().max(500, "Descrição: máximo de 500 caracteres")),
  fimEm: opcional(z.iso.date("Data de término inválida")),
  maxCobrancas: opcional(z.coerce.number().int().min(1).max(120, "Máximo de 120 cobranças")),
  encargos: encargos.nullable().optional(),
});

const edicaoBody = assinaturaBody.omit({ maxCobrancas: true }).extend({
  aplicarPendentes: z.boolean().default(false),
});

const padroesBody = encargos.extend({
  usarPadraoAsaas: z.boolean(),
  grupoClientePadrao: z.string().trim().max(100, "Grupo: máximo de 100 caracteres").nullable().optional(),
});

export async function assinaturaRoutes(app: FastifyInstance) {
  // Dados para o formulário: planos ativos e os padrões de multa/juros/desconto
  app.get("/assinaturas/opcoes", async () => {
    const [planos, padroes] = await Promise.all([
      prisma.plano.findMany({
        where: { ativo: true },
        select: { id: true, nome: true, valor: true, periodicidade: true, produto: { select: { nome: true } } },
        orderBy: [{ produto: { nome: "asc" } }, { nome: "asc" }],
      }),
      lerPadroes(),
    ]);
    return { planos: planos.map((p) => ({ ...p, valor: Number(p.valor) })), padroes };
  });

  // ---------- POST criar assinatura no Asaas ----------
  app.post<{ Params: { id: string } }>("/clientes/:id/assinaturas", async (req, reply) => {
    const d = assinaturaBody.parse(req.body);
    if (d.fimEm && d.fimEm < d.proximoVencimento) return reply.code(400).send({ erro: "O término deve ser depois do 1º vencimento." });
    const r = await criarAssinatura(req.params.id, d, req.usuario?.email);
    await auditar(req, "assinatura.criar", "Assinatura", r.id, {
      clienteId: req.params.id, asaasSubscriptionId: r.asaasSubscriptionId, valor: d.valor, metodo: d.metodo, ciclo: d.ciclo,
    });
    return reply.code(201).send(r);
  });

  // ---------- PUT editar ----------
  app.put<{ Params: { id: string } }>("/assinaturas/:id", async (req, reply) => {
    const d = edicaoBody.parse(req.body);
    if (d.fimEm && d.fimEm < d.proximoVencimento) return reply.code(400).send({ erro: "O término deve ser depois do próximo vencimento." });
    const r = await editarAssinatura(req.params.id, d, req.usuario?.email);
    await auditar(req, "assinatura.editar", "Assinatura", r.id, { valor: d.valor, metodo: d.metodo, ciclo: d.ciclo, aplicarPendentes: d.aplicarPendentes });
    return r;
  });

  // ---------- Pausar / reativar ----------
  app.post<{ Params: { id: string } }>("/assinaturas/:id/pausar", async (req) => {
    const r = await mudarSituacao(req.params.id, "INACTIVE");
    await auditar(req, "assinatura.pausar", "Assinatura", r.id);
    return r;
  });
  app.post<{ Params: { id: string } }>("/assinaturas/:id/reativar", async (req) => {
    const r = await mudarSituacao(req.params.id, "ACTIVE");
    await auditar(req, "assinatura.reativar", "Assinatura", r.id);
    return r;
  });

  // ---------- DELETE cancelar (somente admin) ----------
  app.delete<{ Params: { id: string } }>("/assinaturas/:id", { preHandler: somenteAdmin }, async (req) => {
    const r = await cancelarAssinatura(req.params.id);
    await auditar(req, "assinatura.cancelar", "Assinatura", r.id);
    return r;
  });

  // Link de pagamento da próxima cobrança em aberto (o cliente escolhe/paga por ali, inclusive cartão)
  app.get<{ Params: { id: string } }>("/assinaturas/:id/link", async (req) => {
    return (await linkPagamento(req.params.id)) ?? { linkPagamento: null };
  });

  // ---------- Padrões de cobrança ----------
  app.get("/configuracoes/cobranca", async () => lerPadroes());
  app.put("/configuracoes/cobranca", { preHandler: somenteAdmin }, async (req) => {
    const d = padroesBody.parse(req.body);
    const r = await salvarPadroes(d, req.usuario?.email);
    await auditar(req, "configuracao.cobranca", "ConfiguracaoCobranca", "padrao", d);
    return r;
  });
}

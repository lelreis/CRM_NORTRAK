import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { somenteAdmin } from "../auth/plugin.js";
import { auditar } from "../lib/auditoria.js";

const planoBody = z.object({
  nome: z.string().trim().min(2, "Informe o nome do plano"),
  descricao: z.string().trim().optional(),
  // aceita 99.9, "99.90" ou "99,90"
  valor: z.preprocess(
    (v) =>
      typeof v !== "string" ? v
      : v.includes(",") ? Number(v.replace(/\./g, "").replace(",", "."))
      : Number(v),
    z.number({ error: "Valor inválido" }).positive("Valor deve ser maior que zero"),
  ),
  periodicidade: z.enum(["MENSAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL"]).default("MENSAL"),
  produtoId: z.uuid("Selecione um produto"),
  ativo: z.boolean().default(true),
});

const serializar = <T extends { valor: unknown }>(p: T) => ({ ...p, valor: Number(p.valor) });

export async function planoRoutes(app: FastifyInstance) {
  app.get("/produtos", async () => prisma.produto.findMany({ orderBy: { nome: "asc" } }));

  // Produtos agrupam os planos (ex.: "Assinatura mensal", "Consultoria"). Só administradores.
  const produtoBody = z.object({ nome: z.string().trim().min(2, "Informe o nome do produto").max(60) });
  const slug = (nome: string) =>
    nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "produto";

  app.post("/produtos", { preHandler: somenteAdmin }, async (req, reply) => {
    const { nome } = produtoBody.parse(req.body);
    const base = slug(nome);
    const usados = await prisma.produto.count({ where: { slug: { startsWith: base } } });
    const produto = await prisma.produto.create({ data: { nome, slug: usados ? `${base}-${usados + 1}` : base } });
    await auditar(req, "produto.criar", "Produto", produto.id, { nome });
    return reply.code(201).send(produto);
  });

  app.patch<{ Params: { id: string } }>("/produtos/:id", { preHandler: somenteAdmin }, async (req) => {
    const { nome } = produtoBody.parse(req.body);
    const produto = await prisma.produto.update({ where: { id: req.params.id }, data: { nome } });
    await auditar(req, "produto.editar", "Produto", produto.id, { nome });
    return produto;
  });

  app.delete<{ Params: { id: string } }>("/produtos/:id", { preHandler: somenteAdmin }, async (req, reply) => {
    const planos = await prisma.plano.count({ where: { produtoId: req.params.id } });
    if (planos) return reply.code(409).send({ erro: "Este produto tem planos. Exclua ou mova os planos antes." });
    await prisma.produto.delete({ where: { id: req.params.id } });
    await auditar(req, "produto.excluir", "Produto", req.params.id, {});
    return { ok: true };
  });

  app.get("/planos", async () => {
    const planos = await prisma.plano.findMany({
      include: { produto: true, _count: { select: { clientes: true } } },
      orderBy: [{ produto: { nome: "asc" } }, { nome: "asc" }],
    });
    return planos.map(serializar);
  });

  app.post("/planos", { preHandler: somenteAdmin }, async (req, reply) => {
    const r = planoBody.safeParse(req.body);
    if (!r.success) return reply.code(400).send({ erro: r.error.issues[0]?.message, campos: z.flattenError(r.error).fieldErrors });
    const plano = await prisma.plano.create({ data: r.data, include: { produto: true } });
    return reply.code(201).send(serializar(plano));
  });

  app.patch<{ Params: { id: string } }>("/planos/:id", { preHandler: somenteAdmin }, async (req, reply) => {
    const r = planoBody.partial().safeParse(req.body);
    if (!r.success) return reply.code(400).send({ erro: r.error.issues[0]?.message });
    const plano = await prisma.plano.update({ where: { id: req.params.id }, data: r.data, include: { produto: true } });
    return serializar(plano);
  });

  // Plano com clientes não é apagado: é desativado (sai do checkout, clientes continuam).
  app.delete<{ Params: { id: string } }>("/planos/:id", { preHandler: somenteAdmin }, async (req) => {
    const emUso = await prisma.cliente.count({ where: { planoId: req.params.id } });
    if (emUso > 0) {
      await prisma.plano.update({ where: { id: req.params.id }, data: { ativo: false } });
      return { removido: false, desativado: true, clientes: emUso };
    }
    await prisma.plano.delete({ where: { id: req.params.id } });
    return { removido: true };
  });

}

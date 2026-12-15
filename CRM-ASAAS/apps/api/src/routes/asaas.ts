import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { soDigitos } from "../lib/documento.js";
import { asaas } from "../integrations/index.js";
import { somenteAdmin } from "../auth/plugin.js";
import { auditar } from "../lib/auditoria.js";
import { iniciarSincronizacao, progressoAtual, ultimaSincronizacao } from "../services/sincronizacao-asaas.js";
import { aplicarMapeamento, listarMapeamento } from "../services/assinaturas.js";

// /asaas/clientes: consultas SOMENTE LEITURA direto na conta do Asaas.
// /asaas/sincronizacao: importa clientes e cobranças do Asaas para o CRM (só lê do Asaas, grava no CRM).

const filtro = z.object({
  busca: z.string().trim().max(100).optional(),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
});
const POR_PAGINA = 20;

export async function asaasRoutes(app: FastifyInstance) {
  app.get("/asaas/clientes", async (req) => {
    const { busca, pagina } = filtro.parse(req.query);
    const dig = busca ? soDigitos(busca) : "";
    // busca inteligente: CPF/CNPJ se for número, e-mail se tiver @, senão nome
    const f =
      dig.length === 11 || dig.length === 14 ? { cpfCnpj: dig }
      : busca?.includes("@") ? { email: busca }
      : busca ? { name: busca }
      : {};

    const r = await asaas.listarClientesAsaas({ offset: (pagina - 1) * POR_PAGINA, limit: POR_PAGINA, ...f });

    // marca quais já estão ligados a um cliente do CRM
    const ids = r.data.map((c) => c.id);
    const vinculados = await prisma.cliente.findMany({
      where: { asaasCustomerId: { in: ids } },
      select: { id: true, asaasCustomerId: true },
    });
    const noCrm = new Map(vinculados.map((v) => [v.asaasCustomerId, v.id]));

    return {
      pagina,
      porPagina: POR_PAGINA,
      total: r.totalCount,
      temMais: r.hasMore,
      clientes: r.data.map((c) => ({
        id: c.id,
        nome: c.name,
        email: c.email ?? null,
        cpfCnpj: c.cpfCnpj ?? null,
        celular: c.mobilePhone ?? null,
        telefone: c.phone ?? null,
        cidade: c.cityName ?? null,
        uf: c.state ?? null,
        removido: !!c.deleted,
        criadoEm: c.dateCreated ?? null,
        clienteCrmId: noCrm.get(c.id) ?? null,
      })),
    };
  });

  app.get<{ Params: { id: string } }>("/asaas/clientes/:id", async (req, reply) => {
    if (!/^cus_[A-Za-z0-9]+$/.test(req.params.id)) return reply.code(400).send({ erro: "ID do Asaas inválido" });
    const c = await asaas.buscarClienteAsaas(req.params.id);
    const crm = await prisma.cliente.findUnique({ where: { asaasCustomerId: c.id }, select: { id: true } });
    return {
      id: c.id,
      nome: c.name,
      email: c.email ?? null,
      cpfCnpj: c.cpfCnpj ?? null,
      tipoPessoa: c.personType ?? null,
      celular: c.mobilePhone ?? null,
      telefone: c.phone ?? null,
      cep: c.postalCode ?? null,
      endereco: c.address ?? null,
      numero: c.addressNumber ?? null,
      complemento: c.complement ?? null,
      bairro: c.province ?? null,
      cidade: c.cityName ?? null,
      uf: c.state ?? null,
      observacoes: c.observations ?? null,
      referenciaExterna: c.externalReference ?? null,
      notificacoesDesativadas: !!c.notificationDisabled,
      removido: !!c.deleted,
      criadoEm: c.dateCreated ?? null,
      clienteCrmId: crm?.id ?? null,
    };
  });

  // ---------- Sincronização Asaas → CRM (somente admin) ----------
  app.post("/asaas/sincronizacao", { preHandler: somenteAdmin }, async (req, reply) => {
    const r = iniciarSincronizacao(req.usuario?.email);
    if (!r.jaRodando) await auditar(req, "asaas.sincronizar", "SincronizacaoAsaas", r.progresso.id);
    return reply.code(r.jaRodando ? 200 : 202).send(r);
  });

  app.get("/asaas/sincronizacao", async () => {
    const emAndamento = progressoAtual();
    if (emAndamento) return { progresso: emAndamento };
    const u = await ultimaSincronizacao();
    return {
      progresso: null,
      ultima: u ? { situacao: u.situacao, iniciadaEm: u.iniciadaEm, concluidaEm: u.concluidaEm, usuario: u.usuario, resumo: u.resumo, erro: u.erro } : null,
    };
  });

  // ---------- Mapeamento "descrição da assinatura no Asaas" → plano do CRM (somente admin) ----------
  app.get("/asaas/mapeamento-planos", { preHandler: somenteAdmin }, async () => ({
    linhas: await listarMapeamento(),
    planos: await prisma.plano.findMany({
      select: { id: true, nome: true, valor: true, produto: { select: { nome: true } } },
      orderBy: [{ produto: { nome: "asc" } }, { nome: "asc" }],
    }).then((ps) => ps.map((p) => ({ ...p, valor: Number(p.valor) }))),
  }));

  const mapeamentoBody = z.object({ chave: z.string().min(1).max(191), planoId: z.uuid().nullable() });

  app.put("/asaas/mapeamento-planos", { preHandler: somenteAdmin }, async (req) => {
    const { chave, planoId } = mapeamentoBody.parse(req.body);
    const r = await aplicarMapeamento(chave, planoId, req.usuario?.email);
    await auditar(req, "plano.mapear", "MapeamentoPlano", chave, { planoId, ...r });
    return r;
  });

  // aplica de uma vez todas as sugestões automáticas (nome do plano encontrado na descrição)
  app.post("/asaas/mapeamento-planos/sugestoes", { preHandler: somenteAdmin }, async (req) => {
    const linhas = (await listarMapeamento()).filter((l) => !l.planoId && l.sugestaoPlanoId);
    let assinaturas = 0;
    for (const l of linhas) assinaturas += (await aplicarMapeamento(l.chave, l.sugestaoPlanoId, req.usuario?.email)).assinaturas;
    await auditar(req, "plano.mapear-sugestoes", "MapeamentoPlano", null, { descricoes: linhas.length, assinaturas });
    return { descricoes: linhas.length, assinaturas };
  });
}

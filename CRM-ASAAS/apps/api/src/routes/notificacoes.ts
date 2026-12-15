import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { auditar } from "../lib/auditoria.js";
import { somenteAdmin } from "../auth/plugin.js";
import {
  aplicarPadraoATodos,
  definirAplicarNovos,
  lerNotificacoesCliente,
  lerPadraoNotificacoes,
  salvarNotificacoesCliente,
  salvarPadraoDoCliente,
} from "../services/notificacoes.js";

const notificacao = z
  .object({
    id: z.string().min(1).max(60),
    evento: z.string().max(40),
    ordem: z.number().int().min(0),
    ativo: z.boolean(),
    dias: z.number().int(),
    // canal que o Asaas não oferece neste aviso pode vir vazio
    email: z.boolean().catch(false),
    sms: z.boolean().catch(false),
    whatsapp: z.boolean().catch(false),
    voz: z.boolean().catch(false),
  });

const salvarBody = z.object({ ativas: z.boolean(), notificacoes: z.array(notificacao).max(50) });

export async function notificacaoRoutes(app: FastifyInstance) {
  // Configuração atual no Asaas (lida na hora)
  app.get<{ Params: { id: string } }>("/clientes/:id/notificacoes", async (req) => lerNotificacoesCliente(req.params.id));

  // Alterar (somente admin: SMS, WhatsApp e voz podem ter custo por envio no Asaas)
  app.put<{ Params: { id: string } }>("/clientes/:id/notificacoes", { preHandler: somenteAdmin }, async (req) => {
    const d = salvarBody.parse(req.body);
    const r = await salvarNotificacoesCliente(req.params.id, d);
    await auditar(req, "notificacoes.cliente", "Cliente", req.params.id, { ativas: d.ativas, alteradas: r.alteradas });
    return r;
  });

  // Usar a configuração deste cliente como padrão
  app.post<{ Params: { id: string } }>("/clientes/:id/notificacoes/padrao", { preHandler: somenteAdmin }, async (req) => {
    const r = await salvarPadraoDoCliente(req.params.id, req.usuario?.email);
    await auditar(req, "notificacoes.padrao", "ConfiguracaoNotificacoes", "padrao", { modelo: req.params.id });
    return r;
  });

  app.get("/configuracoes/notificacoes", { preHandler: somenteAdmin }, async () => lerPadraoNotificacoes());

  app.put("/configuracoes/notificacoes", { preHandler: somenteAdmin }, async (req) => {
    const { aplicarNovos } = z.object({ aplicarNovos: z.boolean() }).parse(req.body);
    const r = await definirAplicarNovos(aplicarNovos, req.usuario?.email);
    await auditar(req, "notificacoes.aplicar-novos", "ConfiguracaoNotificacoes", "padrao", { aplicarNovos });
    return r;
  });

  // Aplica o padrão em todos os clientes do Asaas (em segundo plano; acompanhe pelo GET acima)
  app.post("/configuracoes/notificacoes/aplicar-todos", { preHandler: somenteAdmin }, async (req, reply) => {
    const r = aplicarPadraoATodos(req.usuario?.email);
    if (!r.jaRodando) await auditar(req, "notificacoes.aplicar-todos", "ConfiguracaoNotificacoes", "padrao");
    return reply.code(r.jaRodando ? 200 : 202).send(r);
  });
}

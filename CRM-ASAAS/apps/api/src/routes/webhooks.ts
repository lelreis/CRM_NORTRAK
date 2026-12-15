import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { getProvider } from "../integrations/index.js";
import { aplicarEvento } from "../services/eventos-pagamento.js";

export async function webhookRoutes(app: FastifyInstance) {
  // POST /api/webhooks/asaas (e futuramente /api/webhooks/<outro-provedor>)
  app.post<{ Params: { provedor: string } }>("/webhooks/:provedor", async (req, reply) => {
    let provider;
    try {
      provider = getProvider(req.params.provedor);
    } catch {
      return reply.code(404).send({ erro: "Integração desconhecida" });
    }

    if (!provider.validarWebhook(req.headers)) {
      return reply.code(401).send({ erro: "Token do webhook inválido" });
    }

    const { eventoOriginal, externoId, evento } = provider.interpretarWebhook(req.body);

    // Idempotência: o provedor pode reenviar o mesmo evento.
    if (externoId) {
      const jaProcessado = await prisma.webhookEvento.findFirst({
        where: { provedor: provider.nome, externoId, processadoEm: { not: null } },
      });
      if (jaProcessado) return reply.code(200).send({ ok: true, duplicado: true });
    }

    const log = await prisma.webhookEvento.create({
      data: { provedor: provider.nome, evento: eventoOriginal, externoId, payload: req.body as object },
    });

    try {
      const resultado = await aplicarEvento(evento);
      await prisma.webhookEvento.update({ where: { id: log.id }, data: { processadoEm: new Date() } });
      return reply.code(200).send({ ok: true, resultado });
    } catch (e) {
      const erro = e instanceof Error ? e.message : String(e);
      req.log.error({ erro, evento: eventoOriginal }, "falha ao processar webhook");
      await prisma.webhookEvento.update({ where: { id: log.id }, data: { erro } });
      // 200 para o Asaas não pausar a fila; o erro fica registrado em WebhookEvento.
      return reply.code(200).send({ ok: false });
    }
  });
}

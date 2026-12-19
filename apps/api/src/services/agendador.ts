// Tarefas automáticas do servidor.
// Sincronização diária Asaas → CRM no horário de ASAAS_SINCRONIZACAO_HORA (horário de Brasília).
// É uma rede de segurança: o dia a dia chega pelos webhooks.
import type { FastifyBaseLogger } from "fastify";
import { prisma } from "../lib/prisma.js";
import { asaasConfig } from "../integrations/asaas/config.js";
import { iniciarSincronizacao } from "./sincronizacao-asaas.js";

const FUSO = "America/Sao_Paulo";
export const USUARIO_AUTOMATICO = "automático";

const horaSP = (d: Date) =>
  Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: FUSO }).format(d));
const diaSP = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(d); // AAAA-MM-DD

export function iniciarAgendador(log: FastifyBaseLogger) {
  const hora = asaasConfig.ASAAS_SINCRONIZACAO_HORA;
  if (hora === null) {
    log.info("sincronização diária com o Asaas desligada");
    return;
  }
  if (!asaasConfig.ASAAS_API_KEY) {
    log.info("sincronização diária não agendada: ASAAS_API_KEY vazia");
    return;
  }

  const verificar = async () => {
    try {
      const agora = new Date();
      if (horaSP(agora) !== hora) return;
      // já rodou hoje? (a verificação acontece várias vezes dentro da mesma hora)
      const ultima = await prisma.sincronizacaoAsaas.findFirst({
        where: { usuario: USUARIO_AUTOMATICO },
        orderBy: { iniciadaEm: "desc" },
      });
      if (ultima && diaSP(ultima.iniciadaEm) === diaSP(agora)) return;

      const r = iniciarSincronizacao(USUARIO_AUTOMATICO);
      log.info({ jaRodando: r.jaRodando }, "sincronização diária com o Asaas iniciada");
    } catch (e) {
      log.error({ e }, "falha ao agendar sincronização diária");
    }
  };

  setInterval(verificar, 5 * 60 * 1000).unref(); // confere a cada 5 minutos
  void verificar();
  log.info(`sincronização diária com o Asaas agendada para as ${hora}h (horário de Brasília)`);
}

import type { FastifyRequest } from "fastify";
import { prisma } from "./prisma.js";

/** Registra quem fez a ação. Nunca derruba a operação principal se falhar. */
export async function auditar(
  req: FastifyRequest,
  acao: string,
  entidade: string,
  entidadeId: string | null,
  detalhes?: Record<string, unknown>,
) {
  try {
    await prisma.auditoria.create({
      data: {
        usuarioId: req.usuario?.id,
        usuario: req.usuario?.email,
        acao,
        entidade,
        entidadeId,
        detalhes: detalhes as object | undefined,
      },
    });
  } catch (e) {
    req.log.error({ e, acao }, "falha ao gravar auditoria");
  }
}

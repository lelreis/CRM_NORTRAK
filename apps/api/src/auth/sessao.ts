import { createHmac, randomBytes } from "node:crypto";
import type { PerfilUsuario } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { env } from "../env.js";

export const COOKIE_SESSAO = "crm_sessao";
const INATIVIDADE_MS = 8 * 60 * 60 * 1000; // expira após 8h sem uso
const DURACAO_MAXIMA_MS = 7 * 24 * 60 * 60 * 1000; // e no máximo 7 dias após o login
const RENOVAR_A_CADA_MS = 5 * 60 * 1000;

export type UsuarioSessao = {
  id: string;
  nome: string;
  email: string;
  perfil: PerfilUsuario;
  trocarSenha: boolean;
};

/** O banco guarda só o HMAC do token: um vazamento do banco não permite usar as sessões. */
const assinar = (token: string) => createHmac("sha256", env.AUTH_SECRET).update(token).digest("hex");

export const cookieOpcoes = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: DURACAO_MAXIMA_MS / 1000,
};

export async function criarSessao(usuarioId: string, ip: string | undefined, userAgent: string | undefined) {
  const token = randomBytes(32).toString("base64url");
  const agora = Date.now();
  await prisma.sessao.create({
    data: {
      tokenHash: assinar(token),
      usuarioId,
      ip,
      userAgent: userAgent?.slice(0, 500),
      expiraEm: new Date(agora + INATIVIDADE_MS),
    },
  });
  return token;
}

export async function validarSessao(token: string | undefined): Promise<{ sessaoId: string; usuario: UsuarioSessao } | null> {
  if (!token || token.length > 100) return null;
  const s = await prisma.sessao.findUnique({ where: { tokenHash: assinar(token) }, include: { usuario: true } });
  if (!s) return null;

  const agora = Date.now();
  const limiteAbsoluto = s.createdAt.getTime() + DURACAO_MAXIMA_MS;
  if (s.expiraEm.getTime() <= agora || limiteAbsoluto <= agora || !s.usuario.ativo) {
    await prisma.sessao.delete({ where: { id: s.id } }).catch(() => {});
    return null;
  }

  // renovação deslizante (no máximo a cada 5 min para não escrever no banco a cada request)
  if (agora - s.ultimoUsoEm.getTime() > RENOVAR_A_CADA_MS) {
    await prisma.sessao.update({
      where: { id: s.id },
      data: { ultimoUsoEm: new Date(agora), expiraEm: new Date(Math.min(agora + INATIVIDADE_MS, limiteAbsoluto)) },
    });
  }

  const u = s.usuario;
  return { sessaoId: s.id, usuario: { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil, trocarSenha: u.trocarSenha } };
}

export async function encerrarSessao(token: string | undefined) {
  if (!token) return;
  await prisma.sessao.deleteMany({ where: { tokenHash: assinar(token) } });
}

export async function encerrarSessoesDoUsuario(usuarioId: string, excetoSessaoId?: string) {
  await prisma.sessao.deleteMany({ where: { usuarioId, ...(excetoSessaoId ? { id: { not: excetoSessaoId } } : {}) } });
}

/** Limpeza periódica de sessões vencidas. */
export async function limparSessoesExpiradas() {
  await prisma.sessao.deleteMany({ where: { expiraEm: { lt: new Date() } } });
}

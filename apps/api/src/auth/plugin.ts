import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { env } from "../env.js";
import { COOKIE_SESSAO, validarSessao, type UsuarioSessao } from "./sessao.js";

declare module "fastify" {
  interface FastifyRequest {
    usuario?: UsuarioSessao;
    sessaoId?: string;
  }
}

// Rotas que não exigem login
const PUBLICAS = [/^\/api\/auth\/login$/, /^\/api\/webhooks\//, /^\/health$/];
// Rotas liberadas enquanto o usuário ainda precisa trocar a senha temporária
const DURANTE_TROCA = [/^\/api\/auth\/(me|logout|trocar-senha)$/];

const caminho = (req: FastifyRequest) => req.url.split("?")[0]!;

export async function authPlugin(app: FastifyInstance) {
  // Proteção CSRF: requisições que alteram dados só são aceitas vindas do próprio painel.
  app.addHook("onRequest", async (req, reply) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
    if (/^\/api\/webhooks\//.test(caminho(req))) return;
    const origem = req.headers.origin;
    if (origem && origem !== env.WEB_ORIGIN) {
      return reply.code(403).send({ erro: "Origem não permitida" });
    }
  });

  app.addHook("onRequest", async (req, reply) => {
    const url = caminho(req);
    if (PUBLICAS.some((r) => r.test(url))) return;

    const sessao = await validarSessao(req.cookies[COOKIE_SESSAO]);
    if (!sessao) return reply.code(401).send({ erro: "Sessão expirada. Faça login novamente.", codigo: "NAO_AUTENTICADO" });

    req.usuario = sessao.usuario;
    req.sessaoId = sessao.sessaoId;

    if (sessao.usuario.trocarSenha && !DURANTE_TROCA.some((r) => r.test(url))) {
      return reply.code(403).send({ erro: "Troque sua senha temporária para continuar.", codigo: "TROCAR_SENHA" });
    }
  });
}

/** preHandler: exige perfil de administrador. */
export async function somenteAdmin(req: FastifyRequest, reply: FastifyReply) {
  if (req.usuario?.perfil !== "ADMIN") {
    return reply.code(403).send({ erro: "Apenas administradores podem fazer isso.", codigo: "SEM_PERMISSAO" });
  }
}

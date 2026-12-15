import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { hashParaComparacaoFalsa, hashSenha, problemaNaSenha, verificarSenha } from "../auth/senha.js";
import {
  COOKIE_SESSAO,
  cookieOpcoes,
  criarSessao,
  encerrarSessao,
  encerrarSessoesDoUsuario,
} from "../auth/sessao.js";

const MAX_TENTATIVAS = 5;
const BLOQUEIO_MS = 15 * 60 * 1000;
const ERRO_LOGIN = "E-mail ou senha inválidos.";

const loginBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(200)),
  senha: z.string().min(1).max(200),
});

const trocaBody = z.object({
  senhaAtual: z.string().min(1).max(200),
  novaSenha: z.string().max(200),
});

export async function authRoutes(app: FastifyInstance) {
  app.post(
    "/auth/login",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const r = loginBody.safeParse(req.body);
      if (!r.success) return reply.code(400).send({ erro: ERRO_LOGIN });
      const { email, senha } = r.data;

      const u = await prisma.usuario.findUnique({ where: { email } });

      if (u?.bloqueadoAte && u.bloqueadoAte > new Date()) {
        const min = Math.ceil((u.bloqueadoAte.getTime() - Date.now()) / 60000);
        return reply.code(429).send({ erro: `Muitas tentativas. Tente novamente em ${min} min.` });
      }

      // Sempre roda o scrypt, mesmo sem usuário, para não revelar pelo tempo quais e-mails existem.
      const ok = await verificarSenha(senha, u?.senhaHash ?? (await hashParaComparacaoFalsa()));

      if (!u || !ok || !u.ativo) {
        if (u) {
          const tentativas = u.tentativasFalhas + 1;
          await prisma.usuario.update({
            where: { id: u.id },
            data:
              tentativas >= MAX_TENTATIVAS
                ? { tentativasFalhas: 0, bloqueadoAte: new Date(Date.now() + BLOQUEIO_MS) }
                : { tentativasFalhas: tentativas },
          });
          req.log.warn({ usuarioId: u.id, tentativas }, "login falhou");
        }
        return reply.code(401).send({ erro: ERRO_LOGIN });
      }

      await prisma.usuario.update({
        where: { id: u.id },
        data: { tentativasFalhas: 0, bloqueadoAte: null, ultimoLoginEm: new Date() },
      });
      const token = await criarSessao(u.id, req.ip, req.headers["user-agent"]);
      reply.setCookie(COOKIE_SESSAO, token, cookieOpcoes);
      req.log.info({ usuarioId: u.id }, "login");
      return {
        usuario: { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil, trocarSenha: u.trocarSenha },
      };
    },
  );

  app.post("/auth/logout", async (req, reply) => {
    await encerrarSessao(req.cookies[COOKIE_SESSAO]);
    reply.clearCookie(COOKIE_SESSAO, { path: "/" });
    return { ok: true };
  });

  app.get("/auth/me", async (req) => ({ usuario: req.usuario }));

  app.post(
    "/auth/trocar-senha",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const r = trocaBody.safeParse(req.body);
      if (!r.success) return reply.code(400).send({ erro: "Preencha a senha atual e a nova senha." });
      const { senhaAtual, novaSenha } = r.data;

      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: req.usuario!.id } });
      if (!(await verificarSenha(senhaAtual, u.senhaHash))) {
        return reply.code(400).send({ erro: "A senha atual está incorreta." });
      }
      const problema = problemaNaSenha(novaSenha);
      if (problema) return reply.code(400).send({ erro: problema });
      if (novaSenha === senhaAtual) return reply.code(400).send({ erro: "A nova senha precisa ser diferente da atual." });

      await prisma.usuario.update({
        where: { id: u.id },
        data: { senhaHash: await hashSenha(novaSenha), trocarSenha: false },
      });
      // encerra as outras sessões abertas com a senha antiga
      await encerrarSessoesDoUsuario(u.id, req.sessaoId);
      return { ok: true };
    },
  );
}

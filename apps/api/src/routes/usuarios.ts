import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { somenteAdmin } from "../auth/plugin.js";
import { gerarSenhaTemporaria, hashSenha } from "../auth/senha.js";
import { encerrarSessoesDoUsuario } from "../auth/sessao.js";

// Nunca devolver senhaHash
const publico = {
  id: true, nome: true, email: true, perfil: true, ativo: true,
  trocarSenha: true, ultimoLoginEm: true, bloqueadoAte: true, createdAt: true,
} as const;

const novoBody = z.object({
  nome: z.string().trim().min(2, "Informe o nome").max(120),
  email: z.string().trim().toLowerCase().pipe(z.email("E-mail inválido").max(200)),
  perfil: z.enum(["ADMIN", "OPERADOR"]).default("OPERADOR"),
});

const editarBody = z.object({
  nome: z.string().trim().min(2).max(120).optional(),
  perfil: z.enum(["ADMIN", "OPERADOR"]).optional(),
  ativo: z.boolean().optional(),
});

export async function usuarioRoutes(app: FastifyInstance) {
  app.addHook("preHandler", somenteAdmin);

  app.get("/usuarios", async () => prisma.usuario.findMany({ select: publico, orderBy: { nome: "asc" } }));

  // Cria o acesso com senha temporária (mostrada uma única vez ao admin)
  app.post("/usuarios", async (req, reply) => {
    const r = novoBody.safeParse(req.body);
    if (!r.success) return reply.code(400).send({ erro: r.error.issues[0]?.message });
    if (await prisma.usuario.findUnique({ where: { email: r.data.email } })) {
      return reply.code(409).send({ erro: "Já existe um usuário com esse e-mail." });
    }
    const senhaTemporaria = gerarSenhaTemporaria();
    const usuario = await prisma.usuario.create({
      data: { ...r.data, senhaHash: await hashSenha(senhaTemporaria), trocarSenha: true },
      select: publico,
    });
    req.log.info({ por: req.usuario!.id, usuarioId: usuario.id }, "usuário criado");
    return reply.code(201).send({ usuario, senhaTemporaria });
  });

  app.patch<{ Params: { id: string } }>("/usuarios/:id", async (req, reply) => {
    const r = editarBody.safeParse(req.body);
    if (!r.success) return reply.code(400).send({ erro: r.error.issues[0]?.message });
    const proprio = req.params.id === req.usuario!.id;
    if (proprio && (r.data.ativo === false || r.data.perfil === "OPERADOR")) {
      return reply.code(400).send({ erro: "Você não pode desativar ou rebaixar o seu próprio acesso." });
    }
    const usuario = await prisma.usuario.update({ where: { id: req.params.id }, data: r.data, select: publico });
    if (r.data.ativo === false || r.data.perfil) await encerrarSessoesDoUsuario(usuario.id);
    return usuario;
  });

  app.post<{ Params: { id: string } }>("/usuarios/:id/redefinir-senha", async (req) => {
    const senhaTemporaria = gerarSenhaTemporaria();
    const usuario = await prisma.usuario.update({
      where: { id: req.params.id },
      data: {
        senhaHash: await hashSenha(senhaTemporaria),
        trocarSenha: true,
        tentativasFalhas: 0,
        bloqueadoAte: null,
      },
      select: publico,
    });
    await encerrarSessoesDoUsuario(usuario.id);
    req.log.info({ por: req.usuario!.id, usuarioId: usuario.id }, "senha redefinida");
    return { usuario, senhaTemporaria };
  });
}

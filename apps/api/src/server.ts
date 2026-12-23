import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { ZodError } from "zod";
import { env } from "./env.js";
import { authPlugin } from "./auth/plugin.js";
import { statusIntegracoes } from "./integrations/index.js";
import { iniciarAgendador } from "./services/agendador.js";
import { IntegracaoError } from "./integrations/types.js";
import { limparSessoesExpiradas } from "./auth/sessao.js";
import { authRoutes } from "./routes/auth.js";
import { usuarioRoutes } from "./routes/usuarios.js";
import { dashboardRoutes } from "./routes/dashboard.js";
import { clienteRoutes } from "./routes/clientes.js";
import { planoRoutes } from "./routes/planos.js";
import { cobrancaRoutes } from "./routes/cobrancas.js";
import { webhookRoutes } from "./routes/webhooks.js";
import { asaasRoutes } from "./routes/asaas.js";
import { assinaturaRoutes } from "./routes/assinaturas.js";
import { notificacaoRoutes } from "./routes/notificacoes.js";
import { faturamentoRoutes } from "./routes/faturamento.js";
import { exportarRoutes } from "./routes/exportar.js";
import { softruckRoutes } from "./routes/softruck.js";

const app = Fastify({
  logger: { level: "info", redact: ["req.headers.cookie", "req.headers[\"asaas-access-token\"]"] },
  // o painel (Next) repassa as requisições do navegador; confia só no proxy local para ler o IP real
  trustProxy: ["127.0.0.1", "::1"],
  bodyLimit: 1_048_576,
});

await app.register(cors, {
  origin: env.WEB_ORIGIN,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
});
// aceita POST com Content-Type JSON e corpo vazio (ex.: logout)
app.removeContentTypeParser("application/json");
app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
  try {
    done(null, body === "" ? {} : JSON.parse(body as string));
  } catch {
    done(Object.assign(new Error("JSON inválido no corpo da requisição."), { statusCode: 400 }), undefined);
  }
});

await app.register(cookie);
await app.register(rateLimit, {
  global: false,
  errorResponseBuilder: (_req, ctx) => ({
    statusCode: 429,
    erro: `Muitas tentativas. Aguarde ${Math.ceil(ctx.ttl / 1000)} segundos e tente de novo.`,
  }),
});

// Erros: validação vira 400 com mensagem amigável; erro interno não expõe detalhes
app.setErrorHandler((err: Error & { statusCode?: number; erro?: string }, req, reply) => {
  if (err instanceof ZodError) {
    return reply.code(400).send({ erro: err.issues[0]?.message ?? "Dados inválidos." });
  }
  // Recusa do provedor (ex.: Asaas): 422 se rejeitou os dados, 502 se falhou/indisponível
  if (err instanceof IntegracaoError) {
    req.log.warn({ provedor: err.provedor, status: err.status, msg: err.message }, "integração recusou");
    const nome = err.provedor === "asaas" ? "Asaas" : err.provedor === "softruck" ? "Softruck" : err.provedor;
    const status = err.status >= 400 && err.status < 500 && err.status !== 401 ? 422 : 502;
    return reply.code(status).send({ erro: `${nome}: ${err.message}`, codigo: "INTEGRACAO" });
  }
  const status = err.statusCode ?? 500;
  if (status < 500) {
    return reply.code(status).send({ erro: err.erro ?? err.message });
  }
  req.log.error(err);
  return reply.code(500).send({ erro: "Erro interno. Tente novamente." });
});

app.setNotFoundHandler((_req, reply) => reply.code(404).send({ erro: "Rota não encontrada." }));

app.addHook("onSend", async (_req, reply) => {
  reply.header("X-Content-Type-Options", "nosniff");
  reply.header("Cache-Control", "no-store");
});

// login obrigatório em tudo, exceto /api/auth/login, webhooks e /health
await authPlugin(app);

app.get("/health", async () => ({ ok: true }));

await app.register(
  async (api) => {
    await api.register(authRoutes);
    await api.register(usuarioRoutes);
    await api.register(dashboardRoutes);
    await api.register(clienteRoutes);
    await api.register(planoRoutes);
    await api.register(cobrancaRoutes);
    await api.register(webhookRoutes);
    await api.register(asaasRoutes);
    await api.register(assinaturaRoutes);
    await api.register(notificacaoRoutes);
    await api.register(faturamentoRoutes);
    await api.register(exportarRoutes);
    await api.register(softruckRoutes);
  },
  { prefix: "/api" },
);

setInterval(() => limparSessoesExpiradas().catch((e) => app.log.error(e)), 60 * 60 * 1000).unref();

try {
  await app.listen({ port: env.PORT, host: "0.0.0.0" });
  app.log.info({ integracoes: statusIntegracoes() }, "integrações carregadas");
  iniciarAgendador(app.log);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
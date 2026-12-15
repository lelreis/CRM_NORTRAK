import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

// apps/api/.env — banco, login e servidor. Cada integração tem o próprio .env.<nome>.
dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../.env"), quiet: true });

// mensagens de validação em português
z.config(z.locales.pt());

const schema = z.object({
  // Banco (MySQL)
  DB_HOST: z.string().default("127.0.0.1"),
  DB_PORT: z.coerce.number().default(3306),
  DB_USER: z.string().min(1, "Informe DB_USER"),
  DB_PASSWORD: z.string().default(""),
  DB_NAME: z.string().min(1, "Informe DB_NAME"),

  // Sessões de login
  AUTH_SECRET: z
    .string({ error: "Defina AUTH_SECRET em apps/api/.env (veja .env.example)" })
    .min(32, "AUTH_SECRET precisa ter pelo menos 32 caracteres"),

  // Servidor
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3333),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Variáveis de ambiente inválidas em apps/api/.env:", z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

const e = parsed.data;

export const env = {
  ...e,
  DATABASE_URL:
    `mysql://${encodeURIComponent(e.DB_USER)}:${encodeURIComponent(e.DB_PASSWORD)}` +
    `@${e.DB_HOST}:${e.DB_PORT}/${encodeURIComponent(e.DB_NAME)}`,
};

// Executa a CLI do Prisma montando a DATABASE_URL a partir de DB_HOST, DB_PORT,
// DB_USER, DB_PASSWORD e DB_NAME do .env.
// Uso: node scripts/prisma.mjs <comando do prisma>   ex.: migrate dev --name init
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: resolve(raiz, ".env") });

const { DB_HOST, DB_PORT = "3306", DB_USER, DB_PASSWORD = "", DB_NAME } = process.env;

if (DB_HOST && DB_USER && DB_NAME) {
  // encodeURIComponent: senha com @, #, % etc. funciona sem precisar codificar à mão
  process.env.DATABASE_URL =
    `mysql://${encodeURIComponent(DB_USER)}:${encodeURIComponent(DB_PASSWORD)}` +
    `@${DB_HOST}:${DB_PORT}/${encodeURIComponent(DB_NAME)}`;
} else if (!process.env.DATABASE_URL && process.argv[2] !== "generate") {
  console.error("Configure DB_HOST, DB_USER e DB_NAME em apps/api/.env (veja .env.example).");
  process.exit(1);
}

const require = createRequire(import.meta.url);
const cli = require.resolve("prisma/build/index.js");
const r = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { stdio: "inherit", cwd: raiz });
process.exit(r.status ?? 1);

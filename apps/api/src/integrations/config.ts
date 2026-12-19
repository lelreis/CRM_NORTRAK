// Cada integração tem seu próprio arquivo de configuração: apps/api/.env.<nome>
// Ex.: .env.asaas, .env.<outra-api>. Os valores NÃO vão para o process.env global,
// então uma integração não enxerga as chaves da outra.
// Em produção, variáveis definidas na hospedagem (process.env) têm prioridade sobre o arquivo.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

// apps/api (funciona tanto em src/ com tsx quanto em dist/ compilado)
export const RAIZ_API = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function carregarConfigIntegracao<S extends z.ZodObject>(nome: string, schema: S): z.infer<S> & { arquivo: string; encontrado: boolean } {
  const arquivo = resolve(RAIZ_API, `.env.${nome}`);
  const encontrado = existsSync(arquivo);
  const doArquivo = encontrado ? dotenv.parse(readFileSync(arquivo)) : {};

  // Só as chaves que o schema conhece, vindas do process.env e COM valor, sobrescrevem o arquivo.
  // (uma linha vazia como "ASAAS_API_KEY=" esquecida no .env principal não apaga o valor do .env.asaas)
  const daHospedagem = Object.fromEntries(
    Object.keys(schema.shape)
      .filter((k) => (process.env[k] ?? "").trim() !== "")
      .map((k) => [k, process.env[k]]),
  );

  const r = schema.safeParse({ ...doArquivo, ...daHospedagem });
  if (!r.success) {
    console.error(`Configuração inválida em .env.${nome}:`, z.flattenError(r.error).fieldErrors);
    process.exit(1);
  }
  return { ...r.data, arquivo: `.env.${nome}`, encontrado };
}

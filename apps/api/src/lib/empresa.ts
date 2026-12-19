// Dados da empresa que usa o CRM: nome, cores e listas do cadastro.
// Ficam em empresa/empresa.json (na raiz do projeto). Cada empresa tem o seu arquivo.
// Outra pasta: EMPRESA_DIR=/caminho/da/pasta no apps/api/.env
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import "../env.js"; // garante o apps/api/.env carregado (EMPRESA_DIR)

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "cor no formato #RRGGBB");
const lista = z.array(z.string().trim().min(1).max(60)).min(1, "a lista precisa de pelo menos um item");

const schema = z.object({
  nome: z.string().trim().min(1).max(80),
  nomeCurto: z.string().trim().min(1).max(30),
  descricao: z.string().trim().max(200).default(""),
  emailExemplo: z.string().trim().default("voce@suaempresa.com.br"),
  cores: z.object({ principal: hex, escura: hex, destaque: hex }),
  origens: lista,
  motivosCancelamento: lista.refine((l) => l.includes("Outro"), "inclua o motivo \"Outro\""),
});
export type Empresa = z.infer<typeof schema>;

const raiz = resolve(fileURLToPath(import.meta.url), "../../../../..");
export const PASTA_EMPRESA = process.env.EMPRESA_DIR ? resolve(process.env.EMPRESA_DIR) : resolve(raiz, "empresa");

function ler(): Empresa {
  const arquivo = resolve(PASTA_EMPRESA, "empresa.json");
  let bruto: unknown;
  try {
    bruto = JSON.parse(readFileSync(arquivo, "utf8"));
  } catch (e) {
    throw new Error(`Não foi possível ler ${arquivo}: ${e instanceof Error ? e.message : e}`);
  }
  const r = schema.safeParse(bruto);
  if (!r.success) {
    const erros = r.error.issues.map((i) => `  - ${i.path.join(".") || "(arquivo)"}: ${i.message}`).join("\n");
    throw new Error(`empresa/empresa.json inválido:\n${erros}`);
  }
  return r.data;
}

export const EMPRESA = ler();

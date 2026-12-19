// Lê empresa/empresa.json (raiz do projeto) no servidor. Cada empresa tem a sua pasta empresa/.
// Mudou o arquivo? Reinicie o painel (npm run start / dev). Outra pasta: EMPRESA_DIR no apps/web/.env.
// só no servidor (usa node:fs)
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export type Empresa = {
  nome: string;
  nomeCurto: string;
  descricao: string;
  emailExemplo: string;
  cores: { principal: string; escura: string; destaque: string };
  origens: string[];
  motivosCancelamento: string[];
};

/** Pasta da marca: EMPRESA_DIR, ou empresa/ na raiz (o painel roda em apps/web). */
export function pastaEmpresa() {
  if (process.env.EMPRESA_DIR) return resolve(process.env.EMPRESA_DIR);
  const candidatas = [resolve(process.cwd(), "empresa"), resolve(process.cwd(), "../../empresa")];
  return candidatas.find((p) => existsSync(resolve(p, "empresa.json"))) ?? candidatas[1]!;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
let cache: Empresa | null = null;

export function empresa(): Empresa {
  if (cache) return cache;
  const arquivo = resolve(pastaEmpresa(), "empresa.json");
  const d = JSON.parse(readFileSync(arquivo, "utf8")) as Partial<Empresa>;
  const cores = d.cores ?? ({} as Empresa["cores"]);
  for (const k of ["principal", "escura", "destaque"] as const) {
    if (!HEX.test(cores[k] ?? "")) throw new Error(`${arquivo}: cores.${k} precisa estar no formato #RRGGBB`);
  }
  cache = {
    nome: d.nome || "CRM Asaas",
    nomeCurto: d.nomeCurto || d.nome || "CRM Asaas",
    descricao: d.descricao ?? "",
    emailExemplo: d.emailExemplo || "voce@suaempresa.com.br",
    cores,
    origens: d.origens ?? [],
    motivosCancelamento: d.motivosCancelamento ?? [],
  };
  return cache;
}

/** Arquivo de logo da empresa (logo.svg ou logo.png), se existir. */
export function arquivoMarca(nome: "logo" | "favicon" | "marca-dagua") {
  const pasta = pastaEmpresa();
  for (const ext of ["svg", "png", "webp", "jpg"]) {
    const p = resolve(pasta, `${nome}.${ext}`);
    if (existsSync(p)) return { caminho: p, ext };
  }
  return null;
}

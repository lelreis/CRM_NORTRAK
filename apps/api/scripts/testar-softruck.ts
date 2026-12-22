// Testa a conexão com a Softruck e mostra o FORMATO dos dados (sem nenhum dado real).
// Uso: npm run softruck:testar
// Os valores são trocados por "texto", "número" etc. Pode colar o resultado no chat sem expor clientes.
import { softruck } from "../src/integrations/softruck/softruck.client.js";
import { softruckAtivo, softruckConfig } from "../src/integrations/softruck/config.js";
import { IntegracaoError } from "../src/integrations/types.js";

function formato(v: unknown, nivel = 0): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}/.test(v) ? "data" : "texto";
  if (typeof v === "number") return "número";
  if (typeof v === "boolean") return "sim/não";
  if (Array.isArray(v)) return v.length ? [formato(v[0], nivel + 1), `(${v.length} itens)`] : [];
  if (typeof v === "object") {
    if (nivel > 6) return "{...}";
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, formato(x, nivel + 1)]));
  }
  return typeof v;
}

/** Totais (count/total) não têm dado pessoal, então mostramos o número. */
function totais(v: unknown): Record<string, number> {
  const r: Record<string, number> = {};
  const fila: unknown[] = [v];
  for (let i = 0; i < fila.length && i < 30; i++) {
    const o = fila[i];
    if (!o || typeof o !== "object" || Array.isArray(o)) continue;
    for (const [k, x] of Object.entries(o as Record<string, unknown>)) {
      if (typeof x === "number" && /count|total/i.test(k)) r[k] = x;
      else if (x && typeof x === "object" && !Array.isArray(x)) fila.push(x);
    }
  }
  return r;
}

if (!softruckAtivo) {
  console.error("Preencha SOFTRUCK_USUARIO e SOFTRUCK_SENHA em apps/api/.env.softruck");
  process.exit(1);
}

console.log(`Softruck: ${softruckConfig.SOFTRUCK_URL} · public-key ${softruckConfig.SOFTRUCK_PUBLIC_KEY ? "preenchida" : "VAZIA"}`);
try {
  await softruck.testarConexao();
  console.log("✔ Login OK\n");
} catch (e) {
  console.error("✘ Login falhou:", e instanceof IntegracaoError ? `${e.message} (status ${e.status})` : e);
  process.exit(1);
}

const passos: [string, () => Promise<unknown>][] = [
  ["perfis de usuário", () => softruck.perfis()],
  ["empresas", () => softruck.listar("enterprises", { limit: 1 })],
  ["usuários", () => softruck.listar("users", { limit: 1 })],
  ["veículos", () => softruck.listar("vehicles", { limit: 1 })],
  ["dispositivos", () => softruck.listar("devices", { limit: 1 })],
  ["chips", () => softruck.listar("chips", { limit: 1 })],
];

// ligações de 1 veículo (o formato não aparece na documentação)
let veiculoId: string | undefined;
passos.push(
  ["ligações veículo → rastreadores", async () => {
    const r = (await softruck.listar<{ data?: { id: string }[] }>("vehicles", { limit: 1 })) ?? {};
    veiculoId = r.data?.[0]?.id;
    if (!veiculoId) return "nenhum veículo";
    return softruck.associacoesVeiculo(veiculoId, "devices");
  }],
  ["ligações veículo → usuários", async () => (veiculoId ? softruck.associacoesVeiculo(veiculoId, "users") : "nenhum veículo")],
);

for (const [nome, fn] of passos) {
  console.log(`===== ${nome.toUpperCase()}`);
  try {
    const r = await fn();
    const t = totais(r);
    if (Object.keys(t).length) console.log("totais:", t);
    console.log(JSON.stringify(formato(r), null, 2));
  } catch (e) {
    console.log("✘", e instanceof IntegracaoError ? `${e.message} (status ${e.status})` : String(e));
  }
  console.log();
}
// Serve a logo e o favicon da pasta empresa/. Sem favicon, gera um com a inicial e a cor da marca.
import { readFileSync } from "node:fs";
import { arquivoMarca, empresa } from "@/lib/empresa";

const TIPOS: Record<string, string> = { svg: "image/svg+xml", png: "image/png", webp: "image/webp", jpg: "image/jpeg" };

export async function GET(_req: Request, { params }: { params: Promise<{ arquivo: string }> }) {
  const { arquivo } = await params;
  const nome = arquivo.replace(/\.[a-z]+$/, "");
  if (nome !== "logo" && nome !== "favicon" && nome !== "marca-dagua") return new Response("Não encontrado", { status: 404 });

  const a = arquivoMarca(nome) ?? (nome === "favicon" ? arquivoMarca("logo") : null);
  const cabecalhos = { "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" };
  if (a) {
    return new Response(readFileSync(a.caminho), {
      headers: { ...cabecalhos, "Content-Type": TIPOS[a.ext]!, ...(a.ext === "svg" ? { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } : {}) },
    });
  }
  if (nome !== "favicon") return new Response("Sem arquivo", { status: 404 });

  const e = empresa();
  const inicial = (e.nomeCurto.trim()[0] ?? "C").toUpperCase().replace(/[<>&"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${e.cores.escura}"/><text x="32" y="44" text-anchor="middle" font-family="Georgia,serif" font-size="36" font-weight="700" fill="${e.cores.principal}">${inicial}</text></svg>`;
  return new Response(svg, { headers: { ...cabecalhos, "Content-Type": "image/svg+xml" } });
}

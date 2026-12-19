// Gera as cores do painel a partir das 3 cores da marca (empresa.json → cores).
// Garante contraste de leitura (WCAG AA) clareando ou escurecendo quando preciso.

type RGB = [number, number, number];
const paraRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const paraHex = (c: RGB) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
/** mistura a com b (t = quanto de b) */
const misturar = (a: string, b: string, t: number) => {
  const x = paraRgb(a), y = paraRgb(b);
  return paraHex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * t) as RGB);
};
const luminancia = (hex: string) => {
  const [r, g, b] = paraRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contraste = (a: string, b: string) => {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
};
/** escurece (ou clareia) `cor` em passos até ter `minimo` de contraste com `fundo` */
const ajustar = (cor: string, fundo: string, minimo: number, alvo: "#000000" | "#ffffff" = luminancia(fundo) > 0.4 ? "#000000" : "#ffffff") => {
  let c = cor;
  for (let i = 0; i < 20 && contraste(c, fundo) < minimo; i++) c = misturar(c, alvo, 0.08);
  return c;
};
const alfa = (hex: string, a: number) => `rgb(${paraRgb(hex).join(" ")} / ${a})`;

export function variaveisTema(cores: { principal: string; escura: string; destaque: string }) {
  const branco = "#ffffff";
  const { principal, destaque } = cores;
  // fundo do menu e textos: precisa ser escura de verdade
  const escura = luminancia(cores.escura) > 0.08 ? ajustar(cores.escura, branco, 12, "#000000") : cores.escura;

  const background = misturar(principal, branco, 0.955);
  const accent = misturar(principal, branco, 0.9);
  const muted = misturar(principal, branco, 0.92);
  const sidebarTexto = ajustar(misturar(principal, branco, 0.72), escura, 7);

  const v: Record<string, string> = {
    "--background": background,
    "--foreground": escura,
    "--card-foreground": escura,
    "--popover-foreground": escura,
    "--primary": ajustar(principal, branco, 4.6, "#000000"),
    "--secondary": muted,
    "--secondary-foreground": escura,
    "--muted": muted,
    "--muted-foreground": ajustar(misturar(escura, branco, 0.4), background, 4.6, "#000000"),
    "--accent": accent,
    "--accent-foreground": ajustar(principal, accent, 5, "#000000"),
    "--border": misturar(principal, branco, 0.88),
    "--input": misturar(principal, branco, 0.83),
    "--ring": principal,
    "--brand-lilas": principal,
    "--brand-noite": escura,
    "--brand-teal": ajustar(destaque, branco, 3, "#000000"),
    // textos e traços claros sobre o fundo escuro (menu, login, cartões em destaque)
    "--brand-claro": sidebarTexto,
    "--brand-suave": ajustar(misturar(principal, branco, 0.35), escura, 4.5),
    "--brand-destaque-claro": ajustar(misturar(destaque, branco, 0.45), escura, 4.5),
    "--chart-1": ajustar(principal, branco, 3, "#000000"),
    "--chart-2": ajustar(destaque, branco, 3, "#000000"),
    "--chart-grade": misturar(principal, branco, 0.9),
    "--sidebar": escura,
    "--sidebar-foreground": sidebarTexto,
    "--sidebar-primary": principal,
    "--sidebar-accent": alfa(principal, 0.3),
    "--sidebar-muted": ajustar(misturar(principal, escura, 0.35), escura, 4.5),
  };
  return `:root{${Object.entries(v).map(([k, x]) => `${k}:${x}`).join(";")}}`;
}

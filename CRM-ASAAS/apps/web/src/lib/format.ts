const brlFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dataFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });
const mesFmt = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

export const brl = (v: number | null | undefined) => (v == null ? "—" : brlFmt.format(v));
export const data = (v: string | Date | null | undefined) => (v ? dataFmt.format(new Date(v)) : "—");
const dataHoraFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
/** "26/11, 14:05" */
export const dataHora = (v: string | Date | null | undefined) => (v ? dataHoraFmt.format(new Date(v)) : "—");
export const iniciais = (nome: string) =>
  nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

/** "2026-08" → "ago" */
export const mesCurto = (yyyyMm: string) => mesFmt.format(new Date(`${yyyyMm}-15T00:00:00Z`)).replace(".", "");

export const pct = (v: number | null | undefined) =>
  v == null ? null : `${v > 0 ? "↑" : v < 0 ? "↓" : ""} ${Math.abs(v).toLocaleString("pt-BR")}%`.trim();

export const METODO: Record<string, string> = {
  PIX: "Pix",
  CARTAO_CREDITO: "Cartão de crédito",
  BOLETO: "Boleto",
  INDEFINIDO: "A definir",
};

// ---------- Máscaras (exibição e digitação) ----------
export const soDigitos = (v: string) => v.replace(/\D/g, "");

export function mascaraCpfCnpj(v: string | null | undefined) {
  const d = soDigitos(v ?? "").slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

export function mascaraTelefone(v: string | null | undefined) {
  const d = soDigitos(v ?? "").slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function mascaraCep(v: string | null | undefined) {
  const d = soDigitos(v ?? "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export const CICLO: Record<string, string> = {
  WEEKLY: "Semanal",
  BIWEEKLY: "Quinzenal",
  MONTHLY: "Mensal",
  BIMONTHLY: "Bimestral",
  QUARTERLY: "Trimestral",
  SEMIANNUALLY: "Semestral",
  YEARLY: "Anual",
};

export const SITUACAO_ASSINATURA: Record<string, string> = {
  ACTIVE: "Ativa",
  INACTIVE: "Pausada",
  EXPIRED: "Encerrada",
};

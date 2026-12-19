"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BadgeDollarSignIcon, EyeIcon, FileTextIcon, RadioIcon, TriangleAlertIcon, Undo2Icon } from "lucide-react";
import { api } from "@/lib/api";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";

type Tipo = "PAGAMENTO" | "RECEBIDO" | "FATURA" | "BOLETO" | "VENCIDA" | "ESTORNO";
type Evento = { id: string; tipo: Tipo; em: string; cliente: string | null; clienteId: string | null; valor: number | null; metodo: string | null; descricao: string | null };
type Resposta = { webhook: { ultimoAviso: string | null; avisosHoje: number }; eventos: Evento[] };

const INFO: Record<Tipo, { texto: string; icone: React.ReactNode; cor: string }> = {
  PAGAMENTO: { texto: "pagou", icone: <BadgeDollarSignIcon />, cor: "bg-success text-success-foreground" },
  RECEBIDO: { texto: "pagou", icone: <BadgeDollarSignIcon />, cor: "bg-success text-success-foreground" },
  FATURA: { texto: "abriu a fatura", icone: <EyeIcon />, cor: "bg-info text-info-foreground" },
  BOLETO: { texto: "abriu o boleto", icone: <FileTextIcon />, cor: "bg-info text-info-foreground" },
  VENCIDA: { texto: "cobrança venceu", icone: <TriangleAlertIcon />, cor: "bg-warning text-warning-foreground" },
  ESTORNO: { texto: "estorno", icone: <Undo2Icon />, cor: "bg-secondary text-muted-foreground" },
};
const FILTROS = [
  { id: "tudo", nome: "Tudo", tipos: null },
  { id: "pagamentos", nome: "Pagamentos", tipos: ["PAGAMENTO", "RECEBIDO"] },
  { id: "visualizacoes", nome: "Visualizações", tipos: ["FATURA", "BOLETO"] },
] as const;

const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const diaHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function quando(iso: string, agora: number) {
  const min = Math.floor((agora - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const mesmoDia = new Date(iso).toDateString() === new Date(agora).toDateString();
  return mesmoDia ? `hoje, ${hora.format(new Date(iso))}` : diaHora.format(new Date(iso));
}

/** O que o Asaas acabou de avisar (pagamentos, faturas abertas…). Atualiza sozinho. */
export function AtividadeTempoReal() {
  const router = useRouter();
  const [r, setR] = useState<Resposta | null>(null);
  const [erro, setErro] = useState(false);
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]["id"]>("tudo");
  const [agora, setAgora] = useState(() => Date.now());
  const vistos = useRef<Set<string> | null>(null);
  const [novos, setNovos] = useState<Set<string>>(new Set());

  useEffect(() => {
    let ativo = true;
    const buscar = async () => {
      try {
        const d = await api<Resposta>("/dashboard/atividade");
        if (!ativo) return;
        // destaca o que chegou desde a última busca e atualiza o resto da página (fila, últimos pagamentos)
        if (vistos.current) {
          const chegaram = d.eventos.filter((e) => !vistos.current!.has(e.id)).map((e) => e.id);
          if (chegaram.length) {
            setNovos(new Set(chegaram));
            router.refresh();
          }
        }
        vistos.current = new Set(d.eventos.map((e) => e.id));
        setR(d);
        setErro(false);
        setAgora(Date.now());
      } catch {
        if (ativo) setErro(true);
      }
    };
    buscar();
    const t = setInterval(() => { if (document.visibilityState === "visible") buscar(); }, 15_000);
    return () => { ativo = false; clearInterval(t); };
  }, [router]);

  const tipos = FILTROS.find((f) => f.id === filtro)!.tipos as readonly Tipo[] | null;
  const lista = (r?.eventos ?? []).filter((e) => !tipos || tipos.includes(e.tipo));
  const conectado = !!r?.webhook.ultimoAviso;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn("inline-flex items-center gap-1.5 text-xs", conectado ? "text-success-foreground" : "text-muted-foreground")}
          title={r?.webhook.ultimoAviso ? `Último aviso do Asaas: ${diaHora.format(new Date(r.webhook.ultimoAviso))}` : undefined}
        >
          <RadioIcon className="size-3.5" aria-hidden="true" />
          {erro
            ? "Sem conexão com a API"
            : !r
              ? "Conectando…"
              : conectado
                ? `Webhook ativo · último aviso ${quando(r.webhook.ultimoAviso!, agora)} · ${r.webhook.avisosHoje} hoje`
                : "Webhook ainda não recebeu avisos do Asaas"}
        </span>
        <div className="ml-auto flex gap-1">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={cn(
                "h-7 rounded-full border border-input px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground",
                filtro === f.id && "border-brand-noite bg-brand-noite text-white hover:text-white",
              )}
            >
              {f.nome}
            </button>
          ))}
        </div>
      </div>

      {r && lista.length === 0 && (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {conectado ? "Nada nas últimas 72 horas." : "Quando o webhook do Asaas estiver ligado, os pagamentos e as faturas abertas aparecem aqui na hora."}
        </p>
      )}
      <ul className="max-h-90 divide-y overflow-y-auto" aria-live="polite">
        {lista.map((e) => {
          const i = INFO[e.tipo];
          return (
            <li key={e.id} className={cn("flex items-center gap-3 py-2.5 transition-colors", novos.has(e.id) && "bg-accent/50")}>
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full [&_svg]:size-4", i.cor)} aria-hidden="true">{i.icone}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">
                  {e.clienteId ? (
                    <Link href={`/clientes?busca=${encodeURIComponent(e.cliente ?? "")}`} className="font-medium hover:text-primary">{e.cliente}</Link>
                  ) : (
                    <span className="font-medium">{e.cliente ?? "Cliente do Asaas"}</span>
                  )}{" "}
                  <span className="text-muted-foreground">
                    {/* no cartão: CONFIRMED é o pagamento; RECEIVED é o dinheiro caindo na conta, dias depois */}
                    {e.tipo === "RECEBIDO" && e.metodo === "CREDIT_CARD" ? "· valor do cartão caiu na conta" : i.texto}
                  </span>
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {quando(e.em, agora)}{e.descricao ? ` · ${e.descricao}` : ""}
                </div>
              </div>
              {e.valor != null && <div className="shrink-0 text-sm font-semibold tabular-nums">{brl(e.valor)}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

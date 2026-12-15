import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { AlertTriangleIcon, EyeIcon, EyeOffIcon, FileSpreadsheetIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { dataHora } from "@/lib/format";
import type { StatusCliente, StatusCobranca } from "@/lib/types";

export function PageHeader({
  titulo,
  descricao,
  children,
}: {
  titulo: React.ReactNode;
  descricao?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-serif text-4xl font-semibold leading-tight">{titulo}</h1>
        {descricao && <p className="mt-2 text-[15px] text-muted-foreground">{descricao}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const CLIENTE: Record<StatusCliente, { label: string; v: "success" | "warning" | "destructive" | "secondary" }> = {
  ATIVO: { label: "Ativo", v: "success" },
  AGUARDANDO_PAGAMENTO: { label: "Aguardando pagamento", v: "warning" },
  INADIMPLENTE: { label: "Inadimplente", v: "destructive" },
  CANCELADO: { label: "Cancelado", v: "secondary" },
};

const COBRANCA: Record<StatusCobranca, { label: string; v: "success" | "warning" | "destructive" | "secondary" }> = {
  PAGA: { label: "Paga", v: "success" },
  PENDENTE: { label: "Pendente", v: "warning" },
  VENCIDA: { label: "Vencida", v: "destructive" },
  ESTORNADA: { label: "Estornada", v: "secondary" },
  CANCELADA: { label: "Cancelada", v: "secondary" },
};

export function StatusClienteBadge({ status }: { status: StatusCliente }) {
  const s = CLIENTE[status];
  return <Badge variant={s.v}>{s.label}</Badge>;
}

export function StatusCobrancaBadge({ status }: { status: StatusCobranca }) {
  const s = COBRANCA[status];
  return <Badge variant={s.v}>{s.label}</Badge>;
}

export function ProdutoBadge({ nome }: { nome: string }) {
  return <Badge variant="default">{nome}</Badge>;
}

export function Avatar({ nome, iniciais, className }: { nome?: string; iniciais: string; className?: string }) {
  return (
    <span
      aria-hidden={nome ? undefined : true}
      title={nome}
      className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground", className)}
    >
      {iniciais}
    </span>
  );
}

export function FiltroPill({ href, ativo, children }: { href: string; ativo: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={ativo ? "true" : undefined}
      className={cn(
        "inline-flex h-9 items-center rounded-full border border-input bg-card px-3.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground",
        ativo && "border-brand-noite bg-brand-noite text-white hover:text-white",
      )}
    >
      {children}
    </Link>
  );
}

export function EstadoVazio({ icone, titulo, texto, className }: { icone: React.ReactNode; titulo: string; texto: string; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 rounded-xl border border-dashed border-input px-4 py-10 text-center", className)}>
      <span className="grid size-11 place-items-center rounded-full bg-success text-success-foreground [&_svg]:size-5">{icone}</span>
      <div className="text-[15px] font-semibold">{titulo}</div>
      <p className="max-w-sm text-sm text-muted-foreground">{texto}</p>
    </div>
  );
}

export function ErroApi({ mensagem }: { mensagem: string }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-5">
      <AlertTriangleIcon className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
      <div>
        <div className="font-semibold">Não foi possível carregar os dados</div>
        <p className="mt-1 text-sm text-muted-foreground">{mensagem}</p>
      </div>
    </div>
  );
}

/** Executa a chamada à API e devolve [dados, erro] para server components. */
export async function carregar<T>(fn: () => Promise<T>): Promise<[T, null] | [null, string]> {
  try {
    return [await fn(), null];
  } catch (e) {
    unstable_rethrow(e); // deixa passar o redirect para /login
    return [null, e instanceof Error ? e.message : "Erro inesperado"];
  }
}

/** Se o cliente já abriu a fatura/boleto de uma cobrança em aberto (dados do Asaas). */
export function Visualizacao({ fatura, boleto, compacto }: { fatura: string | null; boleto: string | null; compacto?: boolean }) {
  const ultima = [fatura, boleto].filter(Boolean).sort().at(-1) ?? null;
  if (!ultima) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="O cliente ainda não abriu a fatura nem o boleto">
        <EyeOffIcon className="size-3.5" aria-hidden="true" />
        {compacto ? "Não vista" : "Cliente ainda não abriu a fatura"}
      </span>
    );
  }
  const partes = [fatura && `fatura ${dataHora(fatura)}`, boleto && `boleto ${dataHora(boleto)}`].filter(Boolean).join(" · ");
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-teal" title={`Visto pelo cliente: ${partes}`}>
      <EyeIcon className="size-3.5" aria-hidden="true" />
      {compacto ? `Vista ${dataHora(ultima)}` : `Cliente abriu: ${partes}`}
    </span>
  );
}

/**
 * Botão "Exportar Excel": baixa a planilha gerada pela API com os mesmos filtros da tela.
 * Só administradores (a API também bloqueia os demais).
 */
export function ExportarExcel({ href, rotulo = "Exportar Excel" }: { href: string; rotulo?: string }) {
  return (
    <a
      href={href}
      download
      className="inline-flex h-10 items-center gap-2 rounded-xl border border-input bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent [&_svg]:size-4"
      title="Baixa uma planilha Excel com os filtros aplicados nesta tela"
    >
      <FileSpreadsheetIcon aria-hidden="true" />
      {rotulo}
    </a>
  );
}

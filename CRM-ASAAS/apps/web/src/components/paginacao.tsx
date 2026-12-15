import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Rodapé de paginação para listas paginadas no servidor.
 * `href(n)` monta o link da página n mantendo os filtros atuais.
 */
export function Paginacao({
  pagina,
  totalPaginas,
  total,
  porPagina,
  itens,
  rotulo,
  href,
}: {
  pagina: number;
  totalPaginas: number;
  total: number;
  porPagina: number;
  itens: number;
  rotulo: string;
  href: (n: number) => string;
}) {
  const de = total === 0 ? 0 : (pagina - 1) * porPagina + 1;
  const ate = (pagina - 1) * porPagina + itens;
  const fmt = (n: number) => n.toLocaleString("pt-BR");

  // até 5 números ao redor da página atual
  const inicio = Math.max(1, Math.min(pagina - 2, totalPaginas - 4));
  const paginas = Array.from({ length: Math.min(5, totalPaginas) }, (_, i) => inicio + i);

  const botao = "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-input bg-card px-2.5 text-[13px] font-medium transition-colors hover:bg-muted";
  const desab = "pointer-events-none opacity-40";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
      <p className="text-[13px] text-muted-foreground">
        {total === 0 ? `Nenhum ${rotulo}` : `${fmt(de)}–${fmt(ate)} de ${fmt(total)} ${rotulo}`}
      </p>
      {totalPaginas > 1 && (
        <nav aria-label="Paginação" className="flex items-center gap-1.5">
          <Link href={href(pagina - 1)} aria-label="Página anterior" className={cn(botao, pagina <= 1 && desab)} aria-disabled={pagina <= 1}>
            <ChevronLeftIcon className="size-4" aria-hidden="true" />
          </Link>
          {paginas.map((n) => (
            <Link
              key={n}
              href={href(n)}
              aria-current={n === pagina ? "page" : undefined}
              className={cn(botao, n === pagina && "border-brand-noite bg-brand-noite text-white hover:bg-brand-noite")}
            >
              {fmt(n)}
            </Link>
          ))}
          {paginas[paginas.length - 1]! < totalPaginas && (
            <>
              <span className="px-0.5 text-muted-foreground" aria-hidden="true">…</span>
              <Link href={href(totalPaginas)} aria-label={`Última página, ${fmt(totalPaginas)}`} className={botao}>{fmt(totalPaginas)}</Link>
            </>
          )}
          <Link href={href(pagina + 1)} aria-label="Próxima página" className={cn(botao, pagina >= totalPaginas && desab)} aria-disabled={pagina >= totalPaginas}>
            <ChevronRightIcon className="size-4" aria-hidden="true" />
          </Link>
        </nav>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { EyeIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiServer as api, usuarioLogado } from "@/lib/api-server";
import type { ClienteLista, Pagina, StatusCliente } from "@/lib/types";
import { Paginacao } from "@/components/paginacao";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErroApi, ExportarExcel, FiltroPill, PageHeader, carregar } from "@/components/shared";
import { ClientesTabela, NovoClienteBotao } from "./clientes-tabela";
import { OrigemFiltro } from "./origem-filtro";
import { SincronizarAsaas } from "@/components/sincronizar-asaas";
import { SincronizarSoftruck } from "@/components/sincronizar-softruck";

export const metadata: Metadata = { title: "Clientes" };
export const dynamic = "force-dynamic";

const FILTROS: { valor?: StatusCliente; label: string }[] = [
  { label: "Todos" },
  { valor: "ATIVO", label: "Ativos" },
  { valor: "AGUARDANDO_PAGAMENTO", label: "Aguardando pagamento" },
  { valor: "INADIMPLENTE", label: "Inadimplentes" },
  { valor: "CANCELADO", label: "Cancelados" },
];

export default async function ClientesPage({ searchParams }: { searchParams: Promise<{ busca?: string; status?: string; removidos?: string; pagina?: string; origem?: string }> }) {
  const { busca = "", status, removidos, pagina = "1", origem } = await searchParams;
  const verRemovidos = removidos === "1";
  const filtros = { ...(busca && { busca }), ...(status && { status }), ...(verRemovidos && { removidos: "1" }), ...(origem && { origem }) };
  const qs = new URLSearchParams({ ...filtros, pagina });
  const eu = await usuarioLogado();
  const [r, erro] = await carregar(() =>
    api<Pagina & { contagem: Partial<Record<StatusCliente, number>>; removidos: number; clientes: ClienteLista[] }>(`/clientes?${qs}`),
  );

  const total = r ? Object.values(r.contagem).reduce((a, b) => a + (b ?? 0), 0) : 0;
  const link = (s?: string) => {
    const p = new URLSearchParams({ ...(busca && { busca }), ...(s && { status: s }), ...(origem && { origem }) });
    return `/clientes${p.size ? `?${p}` : ""}`;
  };

  return (
    <>
      <PageHeader titulo="Clientes" descricao="Cadastro sincronizado com o Asaas: clientes, assinaturas e cobranças.">
        <SincronizarAsaas admin={eu.perfil === "ADMIN"} />
        <SincronizarSoftruck admin={eu.perfil === "ADMIN"} />
        <Button variant="outline" asChild>
          <Link href="/clientes/asaas"><EyeIcon aria-hidden="true" />Consultar no Asaas</Link>
        </Button>
        {eu.perfil === "ADMIN" && <ExportarExcel href={`/api/exportar/clientes?${new URLSearchParams(filtros)}`} />}
        <NovoClienteBotao />
      </PageHeader>

      <div className="flex flex-wrap items-center gap-3">
        <form method="get" action="/clientes" className="relative w-full max-w-105 flex-[1_1_280px]">
          <label htmlFor="busca" className="sr-only">Buscar clientes</label>
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input id="busca" name="busca" type="search" defaultValue={busca} placeholder="Nome, e-mail ou CPF/CNPJ" className="pl-10" />
          {status && <input type="hidden" name="status" value={status} />}
          {verRemovidos && <input type="hidden" name="removidos" value="1" />}
          {origem && <input type="hidden" name="origem" value={origem} />}
        </form>
        <OrigemFiltro />
        <div role="group" aria-label="Filtrar por status" className="flex flex-wrap gap-2">
          {FILTROS.map((f) => {
            const n = f.valor ? r?.contagem[f.valor] ?? 0 : total;
            if (f.valor && n === 0 && status !== f.valor) return null;
            return (
              <FiltroPill key={f.label} href={link(f.valor)} ativo={!verRemovidos && status === f.valor}>
                {f.label} · {n}
              </FiltroPill>
            );
          })}
          {(r?.removidos ?? 0) > 0 && (
            <FiltroPill href={`/clientes?removidos=1${busca ? `&busca=${encodeURIComponent(busca)}` : ""}`} ativo={verRemovidos}>
              Removidos · {r!.removidos}
            </FiltroPill>
          )}
        </div>
      </div>

      {erro || !r ? (
        <ErroApi mensagem={erro ?? ""} />
      ) : (
        <Card className="overflow-hidden">
          <ClientesTabela clientes={r.clientes} perfil={eu.perfil} />
          <Paginacao
            pagina={r.pagina}
            totalPaginas={r.totalPaginas}
            total={r.total}
            porPagina={r.porPagina}
            itens={r.clientes.length}
            rotulo={verRemovidos ? "clientes removidos" : "clientes"}
            href={(n) => `/clientes?${new URLSearchParams({ ...filtros, pagina: String(n) })}`}
          />
        </Card>
      )}
    </>
  );
}
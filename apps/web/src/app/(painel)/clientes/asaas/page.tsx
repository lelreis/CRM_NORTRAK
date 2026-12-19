import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, EyeIcon, SearchIcon } from "lucide-react";
import { apiServer as api } from "@/lib/api-server";
import type { AsaasClientesResposta } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErroApi, PageHeader, carregar } from "@/components/shared";
import { AsaasTabela } from "./asaas-tabela";

export const metadata: Metadata = { title: "Clientes no Asaas" };
export const dynamic = "force-dynamic";

export default async function ClientesAsaasPage({ searchParams }: { searchParams: Promise<{ busca?: string; pagina?: string }> }) {
  const { busca = "", pagina = "1" } = await searchParams;
  const p = Math.max(1, Number(pagina) || 1);
  const qs = new URLSearchParams({ pagina: String(p), ...(busca && { busca }) });
  const [r, erro] = await carregar(() => api<AsaasClientesResposta>(`/asaas/clientes?${qs}`));

  const link = (n: number) => `/clientes/asaas?${new URLSearchParams({ pagina: String(n), ...(busca && { busca }) })}`;
  const de = r ? (r.pagina - 1) * r.porPagina + 1 : 0;
  const ate = r ? de + r.clientes.length - 1 : 0;

  return (
    <>
      <PageHeader titulo="Clientes no Asaas" descricao="Consulta direta na conta do Asaas. Somente leitura: nada é alterado aqui.">
        <Badge variant="info" className="h-7"><EyeIcon aria-hidden="true" />Somente leitura</Badge>
        <Button variant="outline" asChild>
          <Link href="/clientes"><ArrowLeftIcon aria-hidden="true" />Clientes do CRM</Link>
        </Button>
      </PageHeader>

      <form method="get" action="/clientes/asaas" className="relative w-full max-w-105">
        <label htmlFor="busca" className="sr-only">Buscar no Asaas</label>
        <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input id="busca" name="busca" type="search" defaultValue={busca} placeholder="Nome, e-mail ou CPF/CNPJ completo" className="pl-10" />
      </form>

      {erro || !r ? (
        <ErroApi mensagem={erro ?? ""} />
      ) : (
        <Card className="overflow-hidden">
          <AsaasTabela clientes={r.clientes} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
            <p className="text-[13px] text-muted-foreground">
              {r.total === 0 ? "Nenhum cliente encontrado" : `${de}–${ate} de ${r.total} clientes no Asaas`}
            </p>
            <nav aria-label="Paginação" className="flex gap-2">
              {r.pagina > 1 ? (
                <Button size="sm" variant="outline" asChild><Link href={link(r.pagina - 1)}>Anterior</Link></Button>
              ) : (
                <Button size="sm" variant="outline" disabled>Anterior</Button>
              )}
              {r.temMais ? (
                <Button size="sm" variant="outline" asChild><Link href={link(r.pagina + 1)}>Próxima</Link></Button>
              ) : (
                <Button size="sm" variant="outline" disabled>Próxima</Button>
              )}
            </nav>
          </div>
        </Card>
      )}
    </>
  );
}

import type { Metadata } from "next";
import { apiServer as api, usuarioLogado } from "@/lib/api-server";
import { brl, data, METODO } from "@/lib/format";
import type { CobrancasResposta, StatusCobranca } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErroApi, ExportarExcel, FiltroPill, PageHeader, StatusCobrancaBadge, Visualizacao, carregar } from "@/components/shared";
import { SincronizarAsaas } from "@/components/sincronizar-asaas";
import { Paginacao } from "@/components/paginacao";

export const metadata: Metadata = { title: "Cobranças" };
export const dynamic = "force-dynamic";

const FILTROS: { valor?: StatusCobranca; label: string }[] = [
  { label: "Todas" },
  { valor: "PAGA", label: "Pagas" },
  { valor: "PENDENTE", label: "Pendentes" },
  { valor: "VENCIDA", label: "Vencidas" },
];

export default async function FinanceiroPage({ searchParams }: { searchParams: Promise<{ status?: string; de?: string; ate?: string; busca?: string; pagina?: string }> }) {
  const { status, de, ate, busca = "", pagina = "1" } = await searchParams;
  const filtros = { ...(status && { status }), ...(de && { de }), ...(ate && { ate }), ...(busca && { busca }) };
  const qs = new URLSearchParams({ ...filtros, pagina });
  const [r, erro] = await carregar(() => api<CobrancasResposta>(`/cobrancas?${qs}`));
  const eu = await usuarioLogado();

  const link = (s?: string) => {
    const p = new URLSearchParams({ ...(s && { status: s }), ...(de && { de }), ...(ate && { ate }), ...(busca && { busca }) });
    return `/financeiro${p.size ? `?${p}` : ""}`;
  };
  const totalMetodos = r ? Object.values(r.resumo.porMetodo).reduce((a, b) => a + b, 0) : 0;

  return (
    <>
      <PageHeader titulo="Cobranças" descricao="Cobranças confirmadas pela API de pagamentos.">
        <Badge variant="success" className="h-7"><span className="size-2 rounded-full bg-brand-teal" aria-hidden="true" />Asaas</Badge>
        <SincronizarAsaas admin={eu.perfil === "ADMIN"} />
        {eu.perfil === "ADMIN" && <ExportarExcel href={`/api/exportar/cobrancas?${new URLSearchParams(filtros)}`} />}
      </PageHeader>

      {erro || !r ? (
        <ErroApi mensagem={erro ?? ""} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="border-brand-noite bg-brand-noite text-white">
              <CardContent>
                <p className="text-[13px] text-brand-claro">Recebido</p>
                <div className="mt-1.5 font-serif text-3xl font-semibold">{brl(r.resumo.recebido)}</div>
                <p className="mt-0.5 text-xs text-brand-claro">{r.resumo.qtdPagas} cobranças pagas</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <p className="text-[13px] text-muted-foreground">Pendente</p>
                <div className="mt-1.5 font-serif text-3xl font-semibold">{brl(r.resumo.pendente)}</div>
                <p className="mt-0.5 text-xs text-muted-foreground">{r.resumo.qtdPendentes} cobranças em aberto</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <p className="text-[13px] text-muted-foreground">Total emitido</p>
                <div className="mt-1.5 font-serif text-3xl font-semibold">{brl(r.resumo.total)}</div>
                <p className="mt-0.5 text-xs text-muted-foreground">{r.resumo.qtdTotal} cobranças</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <p className="text-[13px] text-muted-foreground">Por método</p>
                <div className="mt-3 flex flex-col gap-2 text-[13px]">
                  {(["PIX", "CARTAO_CREDITO", "BOLETO", "INDEFINIDO"] as const).map((m, i) => (
                    <div key={m} className="flex items-center gap-2">
                      <span className="w-16">{m === "CARTAO_CREDITO" ? "Cartão" : METODO[m]}</span>
                      <div className="h-2 flex-1 rounded bg-muted">
                        <div
                          className="h-full rounded"
                          style={{ width: `${totalMetodos ? (r.resumo.porMetodo[m] / totalMetodos) * 100 : 0}%`, background: ["var(--chart-1)", "var(--chart-2)", "#E08A3C", "var(--input)"][i] }}
                        />
                      </div>
                      <span className="min-w-8 text-right tabular-nums text-muted-foreground">{r.resumo.porMetodo[m]}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <form method="get" action="/financeiro" className="flex flex-wrap items-end gap-3">
              {status && <input type="hidden" name="status" value={status} />}
              <Label className="text-xs font-normal text-muted-foreground">Cliente<Input type="search" name="busca" defaultValue={busca} placeholder="Nome do cliente" className="w-56" /></Label>
              <Label className="text-xs font-normal text-muted-foreground">Vencimento de<Input type="date" name="de" defaultValue={de} className="w-44" /></Label>
              <Label className="text-xs font-normal text-muted-foreground">até<Input type="date" name="ate" defaultValue={ate} className="w-44" /></Label>
              <Button type="submit" variant="outline">Filtrar</Button>
            </form>
            <div role="group" aria-label="Filtrar por status" className="flex flex-wrap gap-2 pb-1">
              {FILTROS.map((f) => (
                <FiltroPill key={f.label} href={link(f.valor)} ativo={status === f.valor}>{f.label}</FiltroPill>
              ))}
            </div>
          </div>

          <Card className="overflow-hidden">
            {r.cobrancas.length === 0 ? (
              <p className="px-4 py-12 text-center text-sm text-muted-foreground">Nenhuma cobrança com esses filtros.</p>
            ) : (
              <Table className="min-w-160">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Cliente</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead>Método</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Vencimento</TableHead>
                    <TableHead>Pago em</TableHead>
                    <TableHead><span className="sr-only">Fatura</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.cobrancas.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">{c.cliente}</TableCell>
                      <TableCell className="font-semibold tabular-nums">{brl(c.valor)}</TableCell>
                      <TableCell className="text-muted-foreground">{METODO[c.metodo]}</TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <StatusCobrancaBadge status={c.status} />
                          {(c.status === "PENDENTE" || c.status === "VENCIDA") && c.linkFatura && (
                            <Visualizacao fatura={c.faturaVistaEm} boleto={c.boletoVistoEm} compacto />
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">{data(c.vencimento)}</TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">{data(c.pagaEm)}</TableCell>
                      <TableCell>
                        {c.linkFatura && (
                          <a href={c.linkFatura} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary hover:underline">Fatura</a>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <Paginacao
              pagina={r.pagina}
              totalPaginas={r.totalPaginas}
              total={r.total}
              porPagina={r.porPagina}
              itens={r.cobrancas.length}
              rotulo="cobranças"
              href={(n) => `/financeiro?${new URLSearchParams({ ...filtros, pagina: String(n) })}`}
            />
          </Card>
        </>
      )}
    </>
  );
}

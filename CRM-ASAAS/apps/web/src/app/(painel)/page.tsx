import Link from "next/link";
import { CheckIcon, CircleCheckIcon, UserPlusIcon } from "lucide-react";
import { apiServer as api, usuarioLogado } from "@/lib/api-server";
import { brl, data, iniciais, METODO, pct } from "@/lib/format";
import type { Dashboard } from "@/lib/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FaturamentoChart, NovosClientesChart, Sparkline } from "@/components/charts";
import { Avatar, ErroApi, EstadoVazio, ProdutoBadge, carregar } from "@/components/shared";
import { AtividadeTempoReal } from "@/components/atividade-tempo-real";

export const dynamic = "force-dynamic";

function saudacao() {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function Kpi({ titulo, valor, rodape }: { titulo: string; valor: string; rodape: string }) {
  return (
    <Card>
      <CardContent>
        <p className="text-[13px] text-muted-foreground">{titulo}</p>
        <div className="mt-1.5 text-2xl font-semibold">{valor}</div>
        <p className="mt-0.5 text-xs text-muted-foreground">{rodape}</p>
      </CardContent>
    </Card>
  );
}

export default async function InicioPage() {
  const [d, erro] = await carregar(() => api<Dashboard>("/dashboard"));
  const eu = await usuarioLogado();
  const mes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).format(new Date());

  return (
    <>
      <div>
        <h1 className="font-serif text-4xl leading-tight">
          {saudacao()}, <span className="font-semibold">{eu.nome.split(" ")[0]}</span>
        </h1>
        <p className="mt-2 text-[15px] text-muted-foreground">Visão geral da operação · {mes}</p>
      </div>

      {erro || !d ? (
        <ErroApi mensagem={erro ?? ""} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card className="relative overflow-hidden border-brand-noite bg-brand-noite text-white">
              <CardContent className="flex flex-col gap-1.5">
                <p className="text-[13px] text-brand-claro">MRR · receita recorrente</p>
                <div className="font-serif text-4xl font-semibold">{brl(d.kpis.mrr)}</div>
                <div className="flex items-center gap-2 text-[13px]">
                  {d.kpis.mrrVariacao != null && (
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-brand-destaque-claro">{pct(d.kpis.mrrVariacao)}</span>
                  )}
                  <span className="text-brand-claro">vs. mês anterior</span>
                </div>
                <Sparkline dados={d.faturamentoMensal} />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] text-muted-foreground">Clientes ativos</p>
                  <span className="grid size-9 place-items-center rounded-[10px] bg-accent text-primary"><CircleCheckIcon className="size-4.5" aria-hidden="true" /></span>
                </div>
                <div className="font-serif text-4xl font-semibold">{d.kpis.clientesAtivos}</div>
                <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                  {d.kpis.clientesAtivosVariacao != null && <Badge variant="success">{pct(d.kpis.clientesAtivosVariacao)}</Badge>}
                  vs. mês anterior
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] text-muted-foreground">Novos clientes · 30 dias</p>
                  <span className="grid size-9 place-items-center rounded-[10px] bg-success text-success-foreground"><UserPlusIcon className="size-4.5" aria-hidden="true" /></span>
                </div>
                <div className="font-serif text-4xl font-semibold">{d.kpis.novosClientes30d}</div>
                <p className="text-[13px] text-muted-foreground">{brl(d.kpis.valorNovosClientes30d)} em novas assinaturas</p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi titulo="Taxa de cancelamento" valor={`${d.kpis.taxaCancelamento.toLocaleString("pt-BR")}%`} rodape="no mês atual" />
            <Kpi titulo="Inadimplência" valor={`${d.kpis.inadimplentes} ${d.kpis.inadimplentes === 1 ? "cliente" : "clientes"}`} rodape={`${brl(d.kpis.valorInadimplencia)} em aberto`} />
            <Kpi titulo="LTV" valor={brl(d.kpis.ltv)} rodape="ticket médio × permanência" />
            <Kpi titulo="Tempo médio de permanência" valor={`${d.kpis.tempoMedioDias} dias`} rodape={d.kpis.cac == null ? "CAC: sem fonte de mídia paga" : `CAC ${brl(d.kpis.cac)}`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Faturamento mensal</CardTitle>
                <span className="text-[13px] text-muted-foreground">últimos 12 meses</span>
              </CardHeader>
              <CardContent><FaturamentoChart dados={d.faturamentoMensal} /></CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Novos clientes × cancelamentos</CardTitle>
              </CardHeader>
              <CardContent><NovosClientesChart dados={d.novosPorMes} /></CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="items-center">
              <CardTitle>Agora no Asaas</CardTitle>
              <span className="text-[13px] text-muted-foreground">pagamentos e faturas abertas, em tempo real</span>
            </CardHeader>
            <CardContent><AtividadeTempoReal /></CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="items-center">
                <CardTitle>Aguardando o 1º pagamento</CardTitle>
                <Button variant="outline" asChild><Link href="/clientes?status=AGUARDANDO_PAGAMENTO">Ver todos</Link></Button>
              </CardHeader>
              <CardContent>
                {d.aguardandoPagamento.length === 0 ? (
                  <EstadoVazio icone={<CheckIcon />} titulo="Tudo em dia" texto="Nenhum cliente novo esperando o primeiro pagamento." />
                ) : (
                  <ul className="divide-y">
                    {d.aguardandoPagamento.map((f) => (
                      <li key={f.id} className="flex items-center gap-3 py-3">
                        <Avatar iniciais={iniciais(f.cliente)} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{f.cliente}</div>
                          <div className="text-xs text-muted-foreground">{f.plano} · cadastrado em {data(f.desde)}</div>
                        </div>
                        {f.produto !== "—" && <ProdutoBadge nome={f.produto} />}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="items-center">
                <CardTitle>Últimos pagamentos</CardTitle>
                <Button variant="outline" asChild><Link href="/financeiro">Ver cobranças</Link></Button>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {d.ultimosPagamentos.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-3">
                      <Avatar iniciais={iniciais(p.cliente)} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{p.cliente}</div>
                        <div className="text-xs text-muted-foreground">{METODO[p.metodo]} · {data(p.pagaEm)}</div>
                      </div>
                      <div className="text-sm font-semibold tabular-nums">{brl(p.valor)}</div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </>
  );
}

"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, ChevronRightIcon, InfoIcon, LoaderCircleIcon, PencilIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { brl, data, dataHora, METODO, pct } from "@/lib/format";
import { CATEGORIAS_SUGERIDAS, GRUPO_TAXA_NOME, nomeTipo } from "@/lib/faturamento";
import type { Despesa, Faturamento, ImportacaoExtrato, LancamentoExtrato, Pagina } from "@/lib/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BarrasLista, FluxoMensalChart, ResultadoChart } from "@/components/faturamento-charts";
import { cn } from "@/lib/utils";

const diaSP = (v: string) => data(`${v.slice(0, 10)}T12:00:00-03:00`);

// ---------- Atualizar (extrato do Asaas) + atualização automática ----------

export function AtualizarFaturamento({ importacao }: { importacao: Faturamento["importacao"] }) {
  const router = useRouter();
  const [p, setP] = useState<ImportacaoExtrato | null>(importacao);
  const [erro, setErro] = useState<string | null>(null);
  const rodando = p?.situacao === "EXECUTANDO";

  // recarrega os números a cada minuto enquanto a aba está aberta
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 60_000);
    return () => clearInterval(t);
  }, [router]);

  // acompanha a importação; quando termina, atualiza a página
  useEffect(() => {
    if (!rodando) return;
    const t = setInterval(async () => {
      try {
        const r = await api<{ progresso: ImportacaoExtrato | null }>("/faturamento/atualizar");
        setP(r.progresso);
        if (r.progresso?.situacao !== "EXECUTANDO") router.refresh();
      } catch { /* tenta de novo no próximo ciclo */ }
    }, 2000);
    return () => clearInterval(t);
  }, [rodando, router]);

  const texto = erro
    ? erro
    : !p
      ? "Atualiza sozinho a cada minuto"
      : p.situacao === "EXECUTANDO"
        ? `Importando extrato do Asaas… ${p.lidos.toLocaleString("pt-BR")}${p.total ? ` de ${p.total.toLocaleString("pt-BR")}` : ""} lançamentos`
        : p.situacao === "FALHOU"
          ? `Falhou ao importar o extrato: ${p.erro}`
          : `Extrato do Asaas atualizado ${dataHora(p.concluidaEm)}${p.novos ? ` · ${p.novos.toLocaleString("pt-BR")} novos` : ""}`;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span role="status" className={cn("text-xs", p?.situacao === "FALHOU" || erro ? "text-destructive" : "text-muted-foreground")}>{texto}</span>
      <Button
        variant="outline"
        disabled={rodando}
        onClick={async () => {
          setErro(null);
          try {
            const r = await enviar<{ progresso: ImportacaoExtrato }>("/faturamento/atualizar", "POST");
            setP(r.progresso);
          } catch (e) {
            setErro(e instanceof Error ? e.message : "Erro ao atualizar");
          }
        }}
      >
        {rodando ? <LoaderCircleIcon className="animate-spin" aria-hidden="true" /> : <RefreshCwIcon aria-hidden="true" />}
        Atualizar do Asaas
      </Button>
    </div>
  );
}

// ---------- Abas ----------

export function FaturamentoTabs({ f }: { f: Faturamento }) {
  const [aba, setAba] = useState("visao");
  return (
    <Tabs value={aba} onValueChange={setAba} className="flex flex-col gap-5">
      <TabsList aria-label="Seções do faturamento" className="self-start">
        <TabsTrigger value="visao">Visão geral</TabsTrigger>
        <TabsTrigger value="despesas">Despesas</TabsTrigger>
        <TabsTrigger value="extrato">Extrato do Asaas</TabsTrigger>
      </TabsList>
      <TabsContent value="visao" className="flex flex-col gap-5"><VisaoGeral f={f} /></TabsContent>
      <TabsContent value="despesas"><DespesasTab de={f.periodo.de} ate={f.periodo.ate} /></TabsContent>
      <TabsContent value="extrato"><ExtratoTab de={f.periodo.de} ate={f.periodo.ate} /></TabsContent>
    </Tabs>
  );
}

// ---------- Visão geral ----------

function Kpi({ titulo, valor, detalhe, variacao, destaque }: { titulo: string; valor: string; detalhe?: string; variacao?: number | null; destaque?: boolean }) {
  return (
    <Card className={cn(destaque && "border-brand-noite bg-brand-noite text-white")}>
      <CardContent className="flex flex-col gap-1">
        <p className={cn("text-[13px]", destaque ? "text-brand-claro" : "text-muted-foreground")}>{titulo}</p>
        <div className="font-serif text-[28px] font-semibold leading-tight tabular-nums">{valor}</div>
        <p className={cn("text-xs", destaque ? "text-brand-claro" : "text-muted-foreground")}>
          {variacao != null && <span className="mr-1 font-medium">{pct(variacao)}</span>}
          {variacao != null ? "vs. período anterior" : detalhe}
          {variacao != null && detalhe ? ` · ${detalhe}` : ""}
        </p>
      </CardContent>
    </Card>
  );
}

function VisaoGeral({ f }: { f: Faturamento }) {
  const k = f.kpis;
  return (
    <>
      {!f.extratoImportado && (
        <p className="flex items-start gap-2 rounded-xl bg-info px-4 py-3 text-sm text-info-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {f.importacao?.situacao === "EXECUTANDO"
            ? "Importando o extrato do Asaas pela primeira vez (últimos 12 meses). Pode levar alguns minutos; as taxas aparecem aqui sozinhas quando terminar."
            : "As taxas vêm do extrato do Asaas, que ainda não foi importado. Clique em “Atualizar do Asaas” (a primeira vez traz os últimos 12 meses e pode levar alguns minutos)."}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi titulo="Recebido bruto" valor={brl(k.bruto)} variacao={k.variacao.bruto} detalhe={`${k.qtdPagas} cobranças pagas`} />
        <Kpi titulo="Taxas do Asaas" valor={brl(k.taxas)} variacao={k.variacao.taxas} detalhe={k.taxasPercentual != null ? `${k.taxasPercentual.toLocaleString("pt-BR")}% do bruto` : undefined} />
        <Kpi titulo="Recebido líquido" valor={brl(k.liquido)} variacao={k.variacao.liquido} />
        <Kpi titulo="Despesas" valor={brl(k.despesas)} variacao={k.variacao.despesas} />
        <Kpi titulo="Resultado" valor={brl(k.resultado)} variacao={k.variacao.resultado} detalhe="líquido − despesas" destaque />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi titulo="A receber (no prazo)" valor={brl(k.aReceber)} detalhe={`${k.qtdAReceber.toLocaleString("pt-BR")} cobranças em aberto · clientes ativos`} />
        <Kpi titulo="Vencido" valor={brl(k.vencido)} detalhe={`${k.qtdVencido.toLocaleString("pt-BR")} cobranças em atraso · clientes ativos`} />
        <Kpi titulo="Inadimplência do período" valor={k.inadimplencia != null ? `${k.inadimplencia.toLocaleString("pt-BR")}%` : "—"} detalhe="do que venceu no período, não foi pago · clientes ativos" />
        <Kpi titulo="MRR" valor={brl(k.mrr)} detalhe="receita recorrente mensal hoje" />
        <Kpi titulo="Ticket médio" valor={brl(k.ticketMedio)} detalhe="por cobrança paga" />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Entradas e saídas por mês (R$)</CardTitle></CardHeader>
          <CardContent><FluxoMensalChart dados={f.serie} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Resultado por mês (R$)</CardTitle></CardHeader>
          <CardContent>
            <ResultadoChart dados={f.serie} />
            <p className="mt-2 text-xs text-muted-foreground">Recebido bruto − taxas do Asaas − despesas.</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Vencido por tempo de atraso</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-4">
            <BarrasLista
              itens={f.vencidoPorIdade.map((v) => ({ nome: v.faixa, valor: v.valor, detalhe: v.qtd.toLocaleString("pt-BR") }))}
              vazio="Nenhuma cobrança em atraso de clientes ativos."
            />
            {f.vencidoClientesSaidos.qtd > 0 && (
              <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                Fora dos números: {brl(f.vencidoClientesSaidos.valor)} em {f.vencidoClientesSaidos.qtd.toLocaleString("pt-BR")} cobranças vencidas de
                clientes cancelados ou removidos. Elas continuam abertas no Asaas; dá para cancelá-las lá ou pela ficha do cliente.
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Taxas do Asaas no período</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-5">
            <BarrasLista itens={f.taxasPorGrupo.filter((g) => g.valor > 0).map((g) => ({ nome: GRUPO_TAXA_NOME[g.grupo], valor: g.valor }))} vazio="Nenhuma taxa no período." />
            {f.taxasPorTipo.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-xs font-medium text-primary">Ver por tipo</summary>
                <ul className="mt-2 divide-y">
                  {f.taxasPorTipo.map((t) => (
                    <li key={t.tipo} className="flex justify-between gap-3 py-1.5 text-xs">
                      <span>{nomeTipo(t.tipo)}</span>
                      <span className="tabular-nums">{brl(t.valor)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Recebido por forma de pagamento</CardTitle></CardHeader>
          <CardContent>
            <BarrasLista itens={f.porMetodo.map((m) => ({ nome: METODO[m.metodo] ?? m.metodo, valor: m.valor, detalhe: `${m.qtd}` }))} vazio="Nenhum recebimento no período." />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Despesas por categoria</CardTitle></CardHeader>
          <CardContent>
            <BarrasLista itens={f.despesasPorCategoria.map((c) => ({ nome: c.categoria, valor: c.valor }))} vazio="Nenhuma despesa lançada no período." />
          </CardContent>
        </Card>
      </div>

      <details className="rounded-xl border bg-card px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Tabela mês a mês</summary>
        <Table className="mt-3 min-w-150">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Mês</TableHead><TableHead className="text-right">Bruto</TableHead><TableHead className="text-right">Taxas</TableHead>
              <TableHead className="text-right">Líquido</TableHead><TableHead className="text-right">Despesas</TableHead><TableHead className="text-right">Resultado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {f.serie.map((m) => (
              <TableRow key={m.mes}>
                <TableCell className="capitalize">{new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m.mes}-15T00:00:00Z`))}</TableCell>
                <TableCell className="text-right tabular-nums">{brl(m.bruto)}</TableCell>
                <TableCell className="text-right tabular-nums">{brl(m.taxas)}</TableCell>
                <TableCell className="text-right tabular-nums">{brl(m.liquido)}</TableCell>
                <TableCell className="text-right tabular-nums">{brl(m.despesas)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{brl(m.resultado)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
      <p className="text-xs text-muted-foreground">
        Recebido = cobranças pagas na data em que o cliente pagou. Taxas = lançamentos de taxa do extrato do Asaas (cobrança, notificações e outras). Despesas = lançadas na aba Despesas.
      </p>
    </>
  );
}

// ---------- Paginação simples (abas que carregam no navegador) ----------

function PaginacaoSimples({ p, ir }: { p: Pagina; ir: (n: number) => void }) {
  if (p.totalPaginas <= 1) return <p className="px-4 py-3 text-xs text-muted-foreground">{p.total} registro(s)</p>;
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-muted-foreground">
      <span>Página {p.pagina} de {p.totalPaginas} · {p.total} registros</span>
      <div className="flex gap-1">
        <Button size="icon-sm" variant="outline" disabled={p.pagina <= 1} onClick={() => ir(p.pagina - 1)} aria-label="Página anterior"><ChevronLeftIcon /></Button>
        <Button size="icon-sm" variant="outline" disabled={p.pagina >= p.totalPaginas} onClick={() => ir(p.pagina + 1)} aria-label="Próxima página"><ChevronRightIcon /></Button>
      </div>
    </div>
  );
}

// ---------- Despesas ----------

type ListaDespesas = Pagina & { soma: number; categorias: string[]; despesas: Despesa[] };

function DespesasTab({ de, ate }: { de: string; ate: string }) {
  const router = useRouter();
  const [lista, setLista] = useState<ListaDespesas | null>(null);
  const [pagina, setPagina] = useState(1);
  const [categoria, setCategoria] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [form, setForm] = useState<Despesa | "nova" | null>(null);
  const [excluindo, setExcluindo] = useState<Despesa | null>(null);
  const [ocupado, startTransition] = useTransition();

  const carregarLista = useCallback(() => {
    const qs = new URLSearchParams({ de, ate, pagina: String(pagina), ...(categoria ? { categoria } : {}) });
    api<ListaDespesas>(`/despesas?${qs}`).then(setLista).catch((e: Error) => setErro(e.message));
  }, [de, ate, pagina, categoria]);
  useEffect(() => { carregarLista(); }, [carregarLista]);

  const alterado = () => { carregarLista(); router.refresh(); };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b px-5 py-4">
        <div className="flex-1">
          <h2 className="font-serif text-lg font-semibold">Despesas de {diaSP(de)} a {diaSP(ate)}</h2>
          <p className="text-[13px] text-muted-foreground">{lista ? `Total: ${brl(lista.soma)}` : "Carregando…"} · use os atalhos de período lá em cima</p>
        </div>
        <NativeSelect aria-label="Filtrar por categoria" value={categoria} onChange={(e) => { setPagina(1); setCategoria(e.target.value); }} className="h-9 w-52">
          <option value="">Todas as categorias</option>
          {lista?.categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </NativeSelect>
        <Button onClick={() => setForm("nova")}><PlusIcon aria-hidden="true" />Nova despesa</Button>
      </div>
      {erro && <p role="alert" className="m-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}
      <Table className="min-w-170">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Data</TableHead><TableHead>Descrição</TableHead><TableHead>Categoria</TableHead>
            <TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lista?.despesas.length === 0 && (
            <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">Nenhuma despesa neste período.</TableCell></TableRow>
          )}
          {lista?.despesas.map((d) => (
            <TableRow key={d.id}>
              <TableCell className="tabular-nums text-muted-foreground">{diaSP(d.data)}</TableCell>
              <TableCell>
                <div className="font-medium">{d.descricao}</div>
                {(d.observacao || d.recorrencia) && (
                  <div className="text-xs text-muted-foreground">{[d.recorrencia && "Repete todo mês", d.observacao].filter(Boolean).join(" · ")}</div>
                )}
              </TableCell>
              <TableCell>{d.categoria}</TableCell>
              <TableCell className="text-right font-medium tabular-nums">{brl(d.valor)}</TableCell>
              <TableCell className="text-right">
                <Button size="icon-sm" variant="ghost" onClick={() => setForm(d)} aria-label={`Editar ${d.descricao}`}><PencilIcon /></Button>
                <Button size="icon-sm" variant="ghost" className="text-destructive" onClick={() => setExcluindo(d)} aria-label={`Excluir ${d.descricao}`}><Trash2Icon /></Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {lista && <PaginacaoSimples p={lista} ir={setPagina} />}

      <DespesaForm
        aberto={form !== null}
        despesa={form === "nova" ? null : form}
        categorias={[...new Set([...(lista?.categorias ?? []), ...CATEGORIAS_SUGERIDAS])]}
        fechar={() => setForm(null)}
        salvo={() => { setForm(null); alterado(); }}
      />

      <Dialog open={excluindo !== null} onOpenChange={(o) => !o && setExcluindo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir “{excluindo?.descricao}”?</DialogTitle>
            <DialogDescription>{excluindo ? `${brl(excluindo.valor)} em ${diaSP(excluindo.data)}.` : ""} Não dá para desfazer.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-6 flex-wrap">
            <Button variant="outline" onClick={() => setExcluindo(null)}>Voltar</Button>
            {excluindo?.recorrencia && (
              <Button
                variant="outline-destructive"
                disabled={ocupado}
                onClick={() => startTransition(async () => { await enviar(`/despesas/${excluindo.id}?futuras=1`, "DELETE"); setExcluindo(null); alterado(); })}
              >
                Esta e as próximas
              </Button>
            )}
            <Button
              variant="destructive"
              disabled={ocupado}
              onClick={() => excluindo && startTransition(async () => { await enviar(`/despesas/${excluindo.id}`, "DELETE"); setExcluindo(null); alterado(); })}
            >
              {excluindo?.recorrencia ? "Só esta" : "Excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function DespesaForm({ aberto, despesa, categorias, fechar, salvo }: {
  aberto: boolean;
  despesa: Despesa | null;
  categorias: string[];
  fechar: () => void;
  salvo: () => void;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) { setErro(null); fechar(); } }}>
      <DialogContent className="max-w-lg">
        <form
          key={despesa?.id ?? "nova"}
          className="flex flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            setErro(null);
            startTransition(async () => {
              try {
                if (despesa) await enviar(`/despesas/${despesa.id}`, "PUT", f);
                else await enviar("/despesas", "POST", f);
                salvo();
              } catch (err) {
                setErro(err instanceof Error ? err.message : "Erro ao salvar");
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{despesa ? "Editar despesa" : "Nova despesa"}</DialogTitle>
            <DialogDescription>Lançamento manual. Entra no resultado do Faturamento pela data informada.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 px-6 py-5 sm:grid-cols-2">
            <Label className="sm:col-span-2">Descrição<Input name="descricao" required minLength={2} maxLength={150} defaultValue={despesa?.descricao} placeholder="Ex.: Aluguel da sede" /></Label>
            <Label>
              Categoria
              <Input name="categoria" required minLength={2} maxLength={60} defaultValue={despesa?.categoria} list="categorias-despesa" autoComplete="off" />
              <datalist id="categorias-despesa">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
            </Label>
            <Label>Valor (R$)<Input name="valor" required inputMode="decimal" defaultValue={despesa ? despesa.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : ""} placeholder="0,00" /></Label>
            <Label>Data<Input name="data" type="date" required defaultValue={despesa ? despesa.data.slice(0, 10) : hoje} /></Label>
            {!despesa && (
              <Label>
                Repetir
                <NativeSelect name="repetirMeses" defaultValue="1">
                  <option value="1">Só este mês</option>
                  {[2, 3, 6, 12, 24, 36].map((n) => <option key={n} value={n}>Por {n} meses</option>)}
                </NativeSelect>
              </Label>
            )}
            <Label className="sm:col-span-2">Observação <Textarea name="observacao" maxLength={1000} defaultValue={despesa?.observacao ?? ""} className="min-h-14" /></Label>
            {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive sm:col-span-2">{erro}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
            <Button type="submit" disabled={salvando}>
              {salvando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
              {despesa ? "Salvar" : "Lançar despesa"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Extrato do Asaas ----------

const FILTROS_EXTRATO = [
  { v: "TODOS", nome: "Tudo" },
  { v: "TAXAS", nome: "Só taxas" },
  { v: "COBRANCA", nome: GRUPO_TAXA_NOME.COBRANCA },
  { v: "NOTIFICACAO", nome: GRUPO_TAXA_NOME.NOTIFICACAO },
  { v: "OUTRAS", nome: GRUPO_TAXA_NOME.OUTRAS },
] as const;

function ExtratoTab({ de, ate }: { de: string; ate: string }) {
  const [grupo, setGrupo] = useState<(typeof FILTROS_EXTRATO)[number]["v"]>("TAXAS");
  const [pagina, setPagina] = useState(1);
  const [lista, setLista] = useState<(Pagina & { lancamentos: LancamentoExtrato[] }) | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const qs = new URLSearchParams({ de, ate, grupo, pagina: String(pagina), porPagina: "50" });
    api<Pagina & { lancamentos: LancamentoExtrato[] }>(`/faturamento/extrato?${qs}`).then(setLista).catch((e: Error) => setErro(e.message));
  }, [de, ate, grupo, pagina]);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-4">
        <h2 className="mr-auto font-serif text-lg font-semibold">Extrato do Asaas · {diaSP(de)} a {diaSP(ate)}</h2>
        {FILTROS_EXTRATO.map((x) => (
          <button
            key={x.v}
            type="button"
            aria-pressed={grupo === x.v}
            onClick={() => { setPagina(1); setGrupo(x.v); }}
            className={cn(
              "inline-flex h-9 items-center rounded-full border border-input bg-card px-3.5 text-[13px] font-medium text-muted-foreground hover:text-foreground",
              grupo === x.v && "border-brand-noite bg-brand-noite text-white hover:text-white",
            )}
          >
            {x.nome}
          </button>
        ))}
      </div>
      {erro && <p role="alert" className="m-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}
      <Table className="min-w-170">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Data</TableHead><TableHead>Lançamento</TableHead><TableHead>Cliente</TableHead><TableHead className="text-right">Valor</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lista?.lancamentos.length === 0 && (
            <TableRow><TableCell colSpan={4} className="py-10 text-center text-muted-foreground">Nenhum lançamento. Se for a primeira vez, clique em “Atualizar do Asaas”.</TableCell></TableRow>
          )}
          {lista?.lancamentos.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="tabular-nums text-muted-foreground">{diaSP(l.data)}</TableCell>
              <TableCell>
                <div className="font-medium">{nomeTipo(l.tipo)}</div>
                {l.descricao && <div className="max-w-md truncate text-xs text-muted-foreground">{l.descricao}</div>}
              </TableCell>
              <TableCell>{l.cliente ?? <span className="text-muted-foreground">—</span>}</TableCell>
              <TableCell className={cn("text-right font-medium tabular-nums", l.valor < 0 && "text-destructive")}>
                {l.valor > 0 ? "+" : ""}{brl(l.valor)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {lista && <PaginacaoSimples p={lista} ir={setPagina} />}
    </Card>
  );
}

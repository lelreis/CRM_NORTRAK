"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArchiveRestoreIcon,
  BellIcon,
  CheckIcon,
  CloudUploadIcon,
  LinkIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  ShoppingCartIcon,
  Undo2Icon,
  XIcon,
  PlusIcon,
  Trash2Icon,
  TriangleAlertIcon,
  BanIcon,
  RotateCcwIcon,
} from "lucide-react";
import { CancelarClienteDialog } from "./cancelar-cliente";
import { api, enviar } from "@/lib/api";
import { brl, CICLO, data, iniciais, mascaraCep, mascaraCpfCnpj, mascaraTelefone, METODO, SITUACAO_ASSINATURA } from "@/lib/format";
import type { AssinaturaResumo, ClienteDetalhe, ClienteLista, CobrancaAberta, CobrancaFicha, Perfil } from "@/lib/types";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar, ProdutoBadge, StatusClienteBadge, StatusCobrancaBadge, Visualizacao } from "@/components/shared";
import { ClienteFormDialog } from "./cliente-form";
import { AssinaturaFormDialog, LinkCopiavel } from "./assinatura-form";
import { CobrancaFormDialog } from "./cobranca-form";
import { NotificacoesDialog } from "./notificacoes-dialog";
import { RastreamentoCliente } from "@/components/rastreamento-cliente";
import { Input, Label } from "@/components/ui/input";

/** Botão "Novo cliente" do cabeçalho da página. */
export function NovoClienteBotao() {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      {msg && <span role="status" className="text-sm text-success-foreground">{msg}</span>}
      <Button variant="outline" onClick={() => setAberto(true)}><PlusIcon aria-hidden="true" />Novo cliente</Button>
      <Button asChild><Link href="/vendas/nova"><ShoppingCartIcon aria-hidden="true" />Nova venda</Link></Button>
      <ClienteFormDialog
        aberto={aberto}
        fechar={() => setAberto(false)}
        salvo={(_id, m) => { setAberto(false); setMsg(m); router.refresh(); }}
      />
    </>
  );
}

export function ClientesTabela({ clientes, perfil }: { clientes: ClienteLista[]; perfil: Perfil }) {
  const router = useRouter();
  const [selecionado, setSelecionado] = useState<string | null>(null);

  if (clientes.length === 0) {
    return <p className="px-4 py-12 text-center text-sm text-muted-foreground">Nenhum cliente encontrado com esses filtros.</p>;
  }

  return (
    <>
      <Table className="min-w-190">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Cliente</TableHead>
            <TableHead>CPF/CNPJ</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Plano</TableHead>
            <TableHead>Origem</TableHead>
            <TableHead>Cliente desde</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {clientes.map((c) => (
            <TableRow key={c.id} data-state={selecionado === c.id ? "selected" : undefined}>
              <TableCell>
                <button
                  type="button"
                  onClick={() => setSelecionado(c.id)}
                  className="group flex min-h-11 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <Avatar iniciais={iniciais(c.nome)} />
                  <span>
                    <span className="block font-medium group-hover:text-primary">{c.nome}</span>
                    <span className="block text-xs text-muted-foreground">{c.email}</span>
                  </span>
                </button>
              </TableCell>
              <TableCell className="tabular-nums text-muted-foreground">{c.cpfCnpj ? mascaraCpfCnpj(c.cpfCnpj) : "—"}</TableCell>
              <TableCell>
                <div className="flex flex-col gap-1">
                  {c.removidoEm ? <Badge variant="secondary">Removido</Badge> : <StatusClienteBadge status={c.status} />}
                  {!c.removidoEm && c.cobranca === "EXTERNA" && <Badge variant="info">Cobrança externa</Badge>}
                  {!c.asaasCustomerId && !c.removidoEm && c.cobranca !== "EXTERNA" && <Badge variant="warning">Fora do Asaas</Badge>}
                </div>
              </TableCell>
              <TableCell>
                {c.plano ? (
                  <>
                    <div className="font-medium">{c.plano}</div>
                    {c.produto && <ProdutoBadge nome={c.produto} />}
                  </>
                ) : (
                  <span className="text-muted-foreground">Sem plano</span>
                )}
              </TableCell>
              <TableCell>
                <div className="text-sm">{c.origem ?? "—"}</div>
                {c.vendedor && <div className="text-xs text-muted-foreground">{c.vendedor}</div>}
              </TableCell>
              <TableCell className="text-muted-foreground">{data(c.clienteDesde)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={selecionado !== null} onOpenChange={(o) => !o && setSelecionado(null)}>
        <DialogContent lado>
          {selecionado && (
            <FichaCliente
              id={selecionado}
              perfil={perfil}
              alterado={() => router.refresh()}
              fechar={() => setSelecionado(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FichaCliente({ id, perfil, alterado, fechar }: { id: string; perfil: Perfil; alterado: () => void; fechar: () => void }) {
  const [c, setC] = useState<ClienteDetalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);
  const [assinaturaForm, setAssinaturaForm] = useState<AssinaturaResumo | "nova" | null>(null);
  const [cancelando, setCancelando] = useState<AssinaturaResumo | null>(null);
  const [link, setLink] = useState<{ id: string; cobranca: CobrancaAberta | null } | null>(null);
  const [notificacoes, setNotificacoes] = useState(false);
  const [cobrancaForm, setCobrancaForm] = useState<CobrancaFicha | "nova" | null>(null);
  const [cancelandoCobranca, setCancelandoCobranca] = useState<CobrancaFicha | null>(null);
  const [estornando, setEstornando] = useState<CobrancaFicha | null>(null);
  const [cancelandoPlano, setCancelandoPlano] = useState(false);
  const [motivoEstorno, setMotivoEstorno] = useState("");
  const [ocupado, startTransition] = useTransition();

  const carregar = useCallback(() => {
    setErro(null);
    api<ClienteDetalhe>(`/clientes/${id}`)
      .then((d) => {
        setC(d);
        // pergunta ao Asaas se o cliente já abriu as faturas em aberto (não trava a ficha)
        if (d.asaasCustomerId && d.cobrancas.some((x) => x.status === "PENDENTE" || x.status === "VENCIDA")) {
          enviar<{ cobrancas: { id: string; faturaVistaEm: string | null; boletoVistoEm: string | null }[] }>(`/clientes/${id}/visualizacoes`, "POST")
            .then((r) =>
              setC((atual) =>
                atual && atual.id === d.id
                  ? {
                      ...atual,
                      cobrancas: atual.cobrancas.map((x) => {
                        const v = r.cobrancas.find((y) => y.id === x.id);
                        return v ? { ...x, faturaVistaEm: v.faturaVistaEm ?? x.faturaVistaEm, boletoVistoEm: v.boletoVistoEm ?? x.boletoVistoEm } : x;
                      }),
                    }
                  : atual,
              ),
            )
            .catch(() => {});
        }
      })
      .catch((e: Error) => setErro(e.message));
  }, [id]);
  useEffect(() => { setC(null); setMsg(null); carregar(); }, [carregar]);

  const acao = (fn: () => Promise<unknown>, sucesso: string, depois?: () => void) =>
    startTransition(async () => {
      setErro(null);
      setMsg(null);
      try {
        await fn();
        setMsg(sucesso);
        carregar();
        alterado();
        depois?.();
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Erro inesperado");
      }
    });

  const verLink = (assinaturaId: string) =>
    startTransition(async () => {
      setErro(null);
      try {
        setLink({ id: assinaturaId, cobranca: await api<CobrancaAberta>(`/assinaturas/${assinaturaId}/link`) });
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Erro ao buscar o link");
      }
    });

  if (!c) {
    return (
      <div className="p-6">
        <DialogTitle className="text-xl">{erro ? "Erro" : "Carregando…"}</DialogTitle>
        <DialogDescription>{erro ?? "Buscando dados do cliente"}</DialogDescription>
      </div>
    );
  }

  const admin = perfil === "ADMIN";
  const removido = !!c.removidoEm;
  const cancelado = !removido && c.status === "CANCELADO";
  const endereco = [c.endereco && `${c.endereco}${c.numero ? `, ${c.numero}` : ""}`, c.complemento, c.bairro, c.cidade && `${c.cidade}${c.uf ? `/${c.uf}` : ""}`, c.cep && mascaraCep(c.cep)]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-center gap-3.5 pr-10">
        <Avatar iniciais={iniciais(c.nome)} className="size-13 bg-brand-noite text-base text-white" />
        <div className="min-w-0">
          <DialogTitle className="text-xl leading-tight">{c.nome}</DialogTitle>
          <DialogDescription className="break-all">{c.email}</DialogDescription>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {removido ? <Badge variant="secondary">Removido em {data(c.removidoEm)}</Badge> : <StatusClienteBadge status={c.status} />}
        {c.plano && <ProdutoBadge nome={c.plano.produto.nome} />}
        {c.asaasCustomerId ? (
          <Badge variant="success" title="ID do cliente no Asaas"><CheckIcon aria-hidden="true" />Asaas · {c.asaasCustomerId}</Badge>
        ) : c.cobranca === "EXTERNA" ? (
          <Badge variant="info" title="Paga por fora do Asaas: não entra no MRR, na inadimplência nem no faturamento">Cobrança externa</Badge>
        ) : (
          <Badge variant="warning">Fora do Asaas</Badge>
        )}
      </div>

      {/* Ações */}
      <div className="flex flex-wrap gap-2">
        {!removido && (
          <Button size="sm" variant="outline" onClick={() => setEditando(true)}><PencilIcon aria-hidden="true" />Editar</Button>
        )}
        {!removido && c.asaasCustomerId && (
          <Button size="sm" variant="outline" onClick={() => setNotificacoes(true)}><BellIcon aria-hidden="true" />Notificações</Button>
        )}
        {!removido && !c.asaasCustomerId && (
          <Button
            size="sm"
            variant={c.cobranca === "EXTERNA" ? "outline" : "default"}
            disabled={ocupado}
            title={c.cobranca === "EXTERNA" ? "Passa a cobrar pelo Asaas: o cliente deixa de ser cobrança externa" : undefined}
            onClick={() => {
              if (c.cobranca === "EXTERNA" && !window.confirm(`Criar ${c.nome} no Asaas? Ele deixa de ser cobrança externa e passa a contar no MRR quando a assinatura for paga.`)) return;
              acao(() => enviar(`/clientes/${c.id}/enviar-asaas`, "POST"), c.cobranca === "EXTERNA" ? "Cliente enviado ao Asaas. Agora ele é cobrado pelo Asaas: crie a assinatura." : "Cliente enviado ao Asaas.");
            }}
          >
            <CloudUploadIcon aria-hidden="true" />{c.cobranca === "EXTERNA" ? "Passar a cobrar pelo Asaas" : "Enviar ao Asaas"}
          </Button>
        )}
        {cancelado && c.asaasCustomerId && (
          <Button size="sm" onClick={() => setAssinaturaForm("nova")}><RotateCcwIcon aria-hidden="true" />Reativar</Button>
        )}
        {cancelado && admin && !c.asaasCustomerId && c.cobranca === "EXTERNA" && (
          <Button size="sm" disabled={ocupado} onClick={() => acao(() => enviar(`/clientes/${c.id}/reativar-externo`, "POST"), "Cliente reativado.")}>
            <RotateCcwIcon aria-hidden="true" />Reativar
          </Button>
        )}
        {admin && !removido && !cancelado && (
          <Button size="sm" variant="outline-destructive" onClick={() => setCancelandoPlano(true)}><BanIcon aria-hidden="true" />Cancelar plano</Button>
        )}
        {admin && !removido && (
          <Button size="sm" variant="outline-destructive" onClick={() => setConfirmarRemocao(true)}><Trash2Icon aria-hidden="true" />Remover</Button>
        )}
        {admin && removido && (
          <Button size="sm" disabled={ocupado} onClick={() => acao(() => enviar(`/clientes/${c.id}/restaurar`, "POST"), "Cliente restaurado. Crie uma nova assinatura para reativar a cobrança.")}>
            <ArchiveRestoreIcon aria-hidden="true" />Restaurar
          </Button>
        )}
      </div>
      {msg && <p role="status" className="-mt-3 rounded-xl bg-success px-4 py-3 text-sm text-success-foreground">{msg}</p>}
      {cancelado && (
        <div className="-mt-2 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm">
          <div className="font-medium text-destructive">
            Plano cancelado{c.canceladoEm ? ` em ${data(c.canceladoEm)}` : ""}{c.canceladoPor ? ` por ${c.canceladoPor}` : ""}
          </div>
          <div className="mt-0.5">Motivo: <strong>{c.motivoCancelamento ?? "não informado"}</strong>{c.detalheCancelamento ? ` · ${c.detalheCancelamento}` : ""}</div>
          <div className="mt-1 text-xs text-muted-foreground">Sem cobranças no Asaas. Para voltar, use “Reativar” e crie a nova assinatura.</div>
        </div>
      )}
      {erro && <p role="alert" className="-mt-3 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}

      <dl className="grid grid-cols-2 gap-4 rounded-xl bg-background p-4">
        <div><dt className="text-xs text-muted-foreground">CPF/CNPJ</dt><dd className="text-sm font-medium tabular-nums">{c.cpfCnpj ? mascaraCpfCnpj(c.cpfCnpj) : "—"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Celular</dt><dd className="text-sm font-medium">{c.celular ? mascaraTelefone(c.celular) : "—"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Plano</dt><dd className="text-sm font-medium">{c.plano?.nome ?? "Sem plano"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Mensalidade</dt><dd className="text-sm font-medium">{c.plano ? brl(c.plano.valor) : "—"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">1º pagamento</dt><dd className="text-sm font-medium">{c.ativadoEm ? data(c.ativadoEm) : "—"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Cliente desde</dt><dd className="text-sm font-medium">{data(c.createdAt)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Origem</dt><dd className="text-sm font-medium">{c.origem ?? "—"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Vendedor</dt><dd className="text-sm font-medium">{c.vendedor ?? "—"}</dd></div>
        {c.grupoAsaas && <div className="col-span-2"><dt className="text-xs text-muted-foreground">Grupo no Asaas</dt><dd className="text-sm font-medium">{c.grupoAsaas}</dd></div>}
        {endereco && <div className="col-span-2"><dt className="text-xs text-muted-foreground">Endereço</dt><dd className="text-sm font-medium">{endereco}</dd></div>}
        {c.observacoes && <div className="col-span-2"><dt className="text-xs text-muted-foreground">Observações</dt><dd className="whitespace-pre-line text-sm">{c.observacoes}</dd></div>}
      </dl>

      <RastreamentoCliente clienteId={c.id} admin={admin} status={c.status} alterado={alterado} />

      <section>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Assinaturas · Asaas <span className="font-normal text-muted-foreground">({c.assinaturas.length})</span></h3>
          {!removido && (
            <Button size="sm" variant="outline" onClick={() => setAssinaturaForm("nova")} disabled={!c.asaasCustomerId} title={c.asaasCustomerId ? undefined : "Envie o cliente ao Asaas primeiro"}>
              <PlusIcon aria-hidden="true" />Nova assinatura
            </Button>
          )}
        </div>
        {c.assinaturas.length === 0 ? (
          <p className="rounded-xl border px-3.5 py-3 text-sm text-muted-foreground">
            Nenhuma assinatura no Asaas.{!removido && !c.asaasCustomerId ? " Envie o cliente ao Asaas para criar uma." : ""}
          </p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {c.assinaturas.map((a) => (
              <li key={a.id} className="px-3.5 py-2.5 text-sm">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{a.plano ?? <span className="text-warning-foreground">Plano não mapeado</span>}</div>
                    <div className="truncate text-xs text-muted-foreground">{a.descricao ?? "sem descrição"}</div>
                    <div className="text-xs text-muted-foreground">
                      {brl(a.valor)} · {CICLO[a.ciclo] ?? a.ciclo} · {METODO[a.metodo]}
                      {a.proximoVencimento ? ` · próx. ${data(a.proximoVencimento)}` : ""}
                      {a.fimEm ? ` · até ${data(a.fimEm)}` : ""}
                    </div>
                  </div>
                  <Badge variant={a.situacao === "ACTIVE" ? "success" : "secondary"}>{SITUACAO_ASSINATURA[a.situacao] ?? a.situacao}</Badge>
                </div>
                {!removido && a.situacao !== "EXPIRED" && (
                  <div className="-ml-2 mt-1.5 flex flex-wrap gap-0.5">
                    <Button size="sm" variant="ghost" className="h-8 px-2" disabled={ocupado} onClick={() => verLink(a.id)}><LinkIcon aria-hidden="true" />Link</Button>
                    <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setAssinaturaForm(a)}><PencilIcon aria-hidden="true" />Editar</Button>
                    {a.situacao === "ACTIVE" ? (
                      <Button size="sm" variant="ghost" className="h-8 px-2" disabled={ocupado} onClick={() => acao(() => enviar(`/assinaturas/${a.id}/pausar`, "POST"), "Assinatura pausada no Asaas: não gera novas cobranças até reativar.")}>
                        <PauseIcon aria-hidden="true" />Pausar
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" className="h-8 px-2" disabled={ocupado} onClick={() => acao(() => enviar(`/assinaturas/${a.id}/reativar`, "POST"), "Assinatura reativada no Asaas.")}>
                        <PlayIcon aria-hidden="true" />Reativar
                      </Button>
                    )}
                    {admin && (
                      <Button size="sm" variant="ghost" className="h-8 px-2 text-destructive" onClick={() => setCancelando(a)}><Trash2Icon aria-hidden="true" />Cancelar</Button>
                    )}
                  </div>
                )}
                {link?.id === a.id && (
                  <div className="mt-2 rounded-lg bg-background p-3 text-xs">
                    {link.cobranca?.linkPagamento ? (
                      <>
                        <span className="font-medium">Próxima cobrança em aberto: {brl(link.cobranca.valor)} · vence {data(`${link.cobranca.vencimento.slice(0, 10)}T12:00:00-03:00`)}</span>
                        <LinkCopiavel url={link.cobranca.linkPagamento} whatsapp={{ nome: c.nome, celular: c.celular, plano: a.plano }} />
                      </>
                    ) : (
                      <span className="text-muted-foreground">Nenhuma cobrança em aberto nesta assinatura.</span>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Cobranças · Asaas <span className="font-normal text-muted-foreground">({c.cobrancas.length}{c.cobrancas.length >= 24 ? "+, as mais recentes" : ""})</span></h3>
          {!removido && (
            <Button size="sm" variant="outline" onClick={() => setCobrancaForm("nova")} disabled={!c.asaasCustomerId} title={c.asaasCustomerId ? undefined : "Envie o cliente ao Asaas primeiro"}>
              <PlusIcon aria-hidden="true" />Nova cobrança
            </Button>
          )}
        </div>
        <ul className="divide-y rounded-xl border">
          {c.cobrancas.length === 0 && <li className="px-3.5 py-3 text-sm text-muted-foreground">Nenhuma cobrança.</li>}
          {c.cobrancas.map((x) => {
            const aberta = x.status === "PENDENTE" || x.status === "VENCIDA";
            const estornavel = x.status === "PAGA" && x.metodo !== "BOLETO";
            return (
              <li key={x.id} className="px-3.5 py-2.5 text-sm">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">
                      {brl(x.valor)}
                      {x.parcela ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">parcela {x.parcela}{x.totalParcelas ? ` de ${x.totalParcelas}` : ""}</span> : null}
                      {x.asaasAssinaturaId ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">· assinatura</span> : null}
                    </div>
                    <div className="text-xs text-muted-foreground">{METODO[x.metodo]} · venc. {data(x.vencimento)}{x.pagaEm ? ` · pago ${data(x.pagaEm)}` : ""}</div>
                    {x.descricao && <div className="truncate text-xs text-muted-foreground">{x.descricao}</div>}
                    {aberta && x.linkFatura && <div className="mt-0.5"><Visualizacao fatura={x.faturaVistaEm} boleto={x.boletoVistoEm} /></div>}
                  </div>
                  <StatusCobrancaBadge status={x.status} />
                  {x.linkFatura && (
                    <a href={x.linkFatura} target="_blank" rel="noreferrer" className="text-xs font-medium text-primary hover:underline" aria-label={`Abrir fatura de ${brl(x.valor)}`}>
                      Fatura
                    </a>
                  )}
                </div>
                {!removido && x.asaasPaymentId && (aberta || (admin && estornavel)) && (
                  <div className="-ml-2 mt-1 flex flex-wrap gap-0.5">
                    {aberta && (
                      <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setCobrancaForm(x)}><PencilIcon aria-hidden="true" />Editar</Button>
                    )}
                    {aberta && admin && (
                      <Button size="sm" variant="ghost" className="h-8 px-2 text-destructive" onClick={() => setCancelandoCobranca(x)}><XIcon aria-hidden="true" />Cancelar</Button>
                    )}
                    {estornavel && admin && (
                      <Button size="sm" variant="ghost" className="h-8 px-2 text-destructive" onClick={() => { setMotivoEstorno(""); setEstornando(x); }}><Undo2Icon aria-hidden="true" />Estornar</Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <ClienteFormDialog
        aberto={editando}
        fechar={() => setEditando(false)}
        cliente={c}
        salvo={(_id, m) => { setEditando(false); setMsg(m); carregar(); alterado(); }}
      />

      <AssinaturaFormDialog
        aberto={assinaturaForm !== null}
        fechar={() => setAssinaturaForm(null)}
        clienteId={c.id}
        assinatura={assinaturaForm === "nova" ? null : assinaturaForm}
        temAtiva={c.assinaturas.some((a) => a.situacao === "ACTIVE")}
        contato={{ nome: c.nome, celular: c.celular }}
        salvo={(m) => { setAssinaturaForm(null); setMsg(m); setLink(null); carregar(); alterado(); }}
      />

      <Dialog open={cancelando !== null} onOpenChange={(o) => !o && setCancelando(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar assinatura {cancelando?.plano ?? cancelando?.descricao ?? ""}?</DialogTitle>
            <DialogDescription>A assinatura é removida no Asaas e para de gerar cobranças.</DialogDescription>
          </DialogHeader>
          <div className="mx-6 mt-5 flex gap-3 rounded-xl border border-[#F4DDB3] bg-[#FFF8EC] p-4 text-sm">
            <TriangleAlertIcon className="mt-0.5 size-4.5 shrink-0 text-warning-foreground" aria-hidden="true" />
            <ul className="flex list-disc flex-col gap-1 pl-4">
              <li>As <strong>cobranças pendentes ou vencidas</strong> desta assinatura também são removidas no Asaas.</li>
              <li>Cobranças já pagas não são afetadas.</li>
              <li>Não dá para desfazer: para voltar a cobrar, crie uma nova assinatura. Para só interromper por um tempo, use <strong>Pausar</strong>.</li>
            </ul>
          </div>
          <DialogFooter className="mt-6">
            <Button variant="outline" onClick={() => setCancelando(null)}>Voltar</Button>
            <Button
              variant="destructive"
              disabled={ocupado}
              onClick={() => cancelando && acao(() => enviar(`/assinaturas/${cancelando.id}`, "DELETE"), "Assinatura cancelada no Asaas.", () => setCancelando(null))}
            >
              Cancelar assinatura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <NotificacoesDialog aberto={notificacoes} fechar={() => setNotificacoes(false)} clienteId={c.id} nome={c.nome} admin={admin} />

      <CobrancaFormDialog
        aberto={cobrancaForm !== null}
        fechar={() => setCobrancaForm(null)}
        clienteId={c.id}
        cobranca={cobrancaForm === "nova" ? null : cobrancaForm}
        contato={{ nome: c.nome, celular: c.celular }}
        salvo={(m) => { setCobrancaForm(null); setMsg(m); carregar(); alterado(); }}
      />

      <CancelarClienteDialog
        cliente={cancelandoPlano ? { id: c.id, nome: c.nome } : null}
        fechar={() => setCancelandoPlano(false)}
        salvo={(m) => { setCancelandoPlano(false); setMsg(m); carregar(); alterado(); }}
      />

      <Dialog open={cancelandoCobranca !== null} onOpenChange={(o) => !o && setCancelandoCobranca(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar cobrança de {cancelandoCobranca ? brl(cancelandoCobranca.valor) : ""}?</DialogTitle>
            <DialogDescription>
              A cobrança é removida no Asaas e o link deixa de funcionar.
              {cancelandoCobranca?.asaasAssinaturaId ? " A assinatura continua gerando as próximas." : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-6 flex-wrap">
            <Button variant="outline" onClick={() => setCancelandoCobranca(null)}>Voltar</Button>
            {cancelandoCobranca?.asaasParcelamentoId && (
              <Button
                variant="outline-destructive"
                disabled={ocupado}
                onClick={() => cancelandoCobranca && acao(() => enviar(`/cobrancas/${cancelandoCobranca.id}?parcelamento=1`, "DELETE"), "Parcelas em aberto canceladas no Asaas.", () => setCancelandoCobranca(null))}
              >
                Todas as parcelas em aberto
              </Button>
            )}
            <Button
              variant="destructive"
              disabled={ocupado}
              onClick={() => cancelandoCobranca && acao(() => enviar(`/cobrancas/${cancelandoCobranca.id}`, "DELETE"), "Cobrança cancelada no Asaas.", () => setCancelandoCobranca(null))}
            >
              {cancelandoCobranca?.asaasParcelamentoId ? "Só esta parcela" : "Cancelar cobrança"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={estornando !== null} onOpenChange={(o) => !o && setEstornando(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Estornar {estornando ? brl(estornando.valor) : ""}?</DialogTitle>
            <DialogDescription>O valor volta para o cliente ({estornando ? METODO[estornando.metodo] : ""}). Não dá para desfazer.</DialogDescription>
          </DialogHeader>
          <div className="mx-6 mt-5 flex flex-col gap-4">
            <div className="flex gap-3 rounded-xl border border-[#F4DDB3] bg-[#FFF8EC] p-4 text-sm">
              <TriangleAlertIcon className="mt-0.5 size-4.5 shrink-0 text-warning-foreground" aria-hidden="true" />
              <ul className="flex list-disc flex-col gap-1 pl-4">
                <li>Cartão: o estorno pode levar até 10 dias úteis para aparecer na fatura do cliente.</li>
                <li>Pix: o valor sai do saldo da conta Asaas. As taxas da cobrança não são devolvidas.</li>
              </ul>
            </div>
            <Label>
              Motivo <span className="font-normal text-muted-foreground">(opcional)</span>
              <Input value={motivoEstorno} onChange={(e) => setMotivoEstorno(e.target.value)} maxLength={200} placeholder="Ex.: cobrança em duplicidade" />
            </Label>
          </div>
          <DialogFooter className="mt-6">
            <Button variant="outline" onClick={() => setEstornando(null)}>Voltar</Button>
            <Button
              variant="destructive"
              disabled={ocupado}
              onClick={() => estornando && acao(() => enviar(`/cobrancas/${estornando.id}/estornar`, "POST", { motivo: motivoEstorno || undefined }), "Estorno solicitado no Asaas.", () => setEstornando(null))}
            >
              Estornar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmarRemocao} onOpenChange={setConfirmarRemocao}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover {c.nome}?</DialogTitle>
            <DialogDescription>Esta ação vale também para o Asaas.</DialogDescription>
          </DialogHeader>
          <div className="mx-6 mt-5 flex gap-3 rounded-xl border border-[#F4DDB3] bg-[#FFF8EC] p-4 text-sm">
            <TriangleAlertIcon className="mt-0.5 size-4.5 shrink-0 text-warning-foreground" aria-hidden="true" />
            <ul className="flex list-disc flex-col gap-1 pl-4">
              <li>O Asaas remove também as <strong>assinaturas</strong> e as <strong>cobranças pendentes ou vencidas</strong> deste cliente.</li>
              <li>Cobranças já pagas não são afetadas.</li>
              <li>O cadastro pode ser restaurado depois, mas as assinaturas não voltam.</li>
            </ul>
          </div>
          <DialogFooter className="mt-6">
            <Button variant="outline" onClick={() => setConfirmarRemocao(false)}>Voltar</Button>
            <Button
              variant="destructive"
              disabled={ocupado}
              onClick={() => acao(() => enviar(`/clientes/${c.id}`, "DELETE"), "Cliente removido no CRM e no Asaas.", () => setConfirmarRemocao(false))}
            >
              Remover cliente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
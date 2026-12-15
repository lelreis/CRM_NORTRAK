"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PackageIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { enviar } from "@/lib/api";
import { brl } from "@/lib/format";
import type { MapeamentoLinha, PadraoNotificacoes, PadroesCobranca, Periodicidade, Plano, Produto, Usuario } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UsuariosTab } from "./usuarios-tab";
import { MapeamentoTab } from "./mapeamento-tab";
import { PadroesTab } from "./padroes-tab";
import { NotificacoesTab } from "./notificacoes-tab";

const PERIODO: Record<Periodicidade, string> = { MENSAL: "Mensal", TRIMESTRAL: "Trimestral", SEMESTRAL: "Semestral", ANUAL: "Anual" };

export function GestaoTabs({ planos, produtos, usuarios, euId, mapeamento, padroes, notificacoes }: {
  planos: Plano[];
  produtos: Produto[];
  usuarios: Usuario[];
  euId: string;
  mapeamento: { linhas: MapeamentoLinha[]; planos: { id: string; nome: string; valor: number; produto: { nome: string } }[] };
  padroes: PadroesCobranca;
  notificacoes: PadraoNotificacoes;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState<Plano | "novo" | null>(null);
  const [excluindo, setExcluindo] = useState<Plano | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, startTransition] = useTransition();
  const [aba, setAba] = useState("planos");
  const [novoUsuario, setNovoUsuario] = useState(false);
  const [produtoForm, setProdutoForm] = useState<Produto | "novo" | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const porProduto = produtos.map((p) => ({ produto: p, planos: planos.filter((x) => x.produtoId === p.id) }));

  return (
    <Tabs value={aba} onValueChange={setAba} className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList aria-label="Seções de gestão">
          <TabsTrigger value="planos">Planos</TabsTrigger>
          <TabsTrigger value="mapeamento">
            Planos do Asaas
            {mapeamento.linhas.some((l) => !l.planoId) && <span className="ml-1.5 inline-block size-2 rounded-full bg-[#E08A3C]" aria-label="há descrições sem plano" />}
          </TabsTrigger>
          <TabsTrigger value="padroes">Padrões de cobrança</TabsTrigger>
          <TabsTrigger value="notificacoes">Notificações</TabsTrigger>
          <TabsTrigger value="usuarios">Usuários</TabsTrigger>
        </TabsList>
        {aba === "planos" && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setProdutoForm("novo")}><PackageIcon aria-hidden="true" />Novo produto</Button>
            <Button onClick={() => setEditando("novo")} disabled={!produtos.length} title={produtos.length ? undefined : "Crie um produto primeiro"}>
              <PlusIcon aria-hidden="true" />Novo plano
            </Button>
          </div>
        )}
        {aba === "usuarios" && <Button onClick={() => setNovoUsuario(true)}><PlusIcon aria-hidden="true" />Novo usuário</Button>}
      </div>

      {msg && <p role="status" className="rounded-xl bg-info px-4 py-3 text-sm text-info-foreground">{msg}</p>}
      {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}

      <TabsContent value="planos" className="flex flex-col gap-5">
        {produtos.length === 0 && (
          <Card>
            <Vazio
              icone={<PackageIcon />}
              titulo="Comece pelos produtos"
              texto="Produtos agrupam os planos (ex.: “Assinatura”, “Consultoria”, “Mensalidade”). Crie um produto e depois os planos com valor e periodicidade."
            />
          </Card>
        )}
        {porProduto.map(({ produto, planos }) => (
          <Card key={produto.id} className="overflow-hidden">
            <div className="flex items-center gap-3 border-b px-5 py-4">
              <div className="flex-1">
                <h2 className="font-serif text-lg font-semibold">{produto.nome}</h2>
                <p className="text-[13px] text-muted-foreground">{planos.filter((p) => p.ativo).length} planos ativos</p>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={`Renomear ${produto.nome}`} onClick={() => setProdutoForm(produto)}><PencilIcon /></Button>
              {planos.length === 0 && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Excluir ${produto.nome}`}
                  className="hover:bg-destructive/10 hover:text-destructive"
                  disabled={ocupado}
                  onClick={() => startTransition(async () => {
                    setErro(null);
                    try {
                      await enviar(`/produtos/${produto.id}`, "DELETE");
                      setMsg(`Produto ${produto.nome} excluído.`);
                      router.refresh();
                    } catch (e) {
                      setErro(e instanceof Error ? e.message : "Erro ao excluir");
                    }
                  })}
                >
                  <Trash2Icon />
                </Button>
              )}
            </div>
            <Table className="min-w-150">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Plano</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Periodicidade</TableHead>
                  <TableHead>Clientes</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {planos.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Nenhum plano neste produto.</TableCell></TableRow>
                )}
                {planos.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <div className="font-medium">{p.nome}</div>
                      {p.descricao && <div className="max-w-80 truncate text-xs text-muted-foreground">{p.descricao}</div>}
                    </TableCell>
                    <TableCell className="font-semibold tabular-nums">{brl(p.valor)}</TableCell>
                    <TableCell className="text-muted-foreground">{PERIODO[p.periodicidade]}</TableCell>
                    <TableCell className="text-muted-foreground">{p._count.clientes}</TableCell>
                    <TableCell>
                      {p.ativo ? (
                        <Badge variant="success"><span className="size-1.5 rounded-full bg-brand-teal" aria-hidden="true" />Ativo</Badge>
                      ) : (
                        <Badge variant="secondary">Inativo</Badge>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <Button variant="ghost" size="icon-sm" aria-label={`Editar ${p.nome}`} onClick={() => setEditando(p)}><PencilIcon /></Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Excluir ${p.nome}`} className="hover:bg-destructive/10 hover:text-destructive" onClick={() => setExcluindo(p)}><Trash2Icon /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        ))}
      </TabsContent>

      <TabsContent value="mapeamento">
        <MapeamentoTab linhas={mapeamento.linhas} planos={mapeamento.planos} />
      </TabsContent>

      <TabsContent value="padroes">
        <PadroesTab padroes={padroes} />
      </TabsContent>

      <TabsContent value="notificacoes">
        <NotificacoesTab inicial={notificacoes} />
      </TabsContent>

      <TabsContent value="usuarios">
        <UsuariosTab usuarios={usuarios} euId={euId} novoAberto={novoUsuario} setNovoAberto={setNovoUsuario} />
      </TabsContent>

      <ProdutoDialog
        produto={produtoForm}
        fechar={() => setProdutoForm(null)}
        salvo={(m) => { setProdutoForm(null); setMsg(m); router.refresh(); }}
      />

      <PlanoDialog
        plano={editando}
        produtos={produtos}
        fechar={() => setEditando(null)}
        salvo={(m) => { setEditando(null); setMsg(m); router.refresh(); }}
      />

      <Dialog open={!!excluindo} onOpenChange={(o) => !o && setExcluindo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {excluindo?.nome}?</DialogTitle>
            <DialogDescription>
              {excluindo && excluindo._count.clientes > 0
                ? `Este plano tem ${excluindo._count.clientes} cliente(s). Ele será desativado: sai do checkout, mas os clientes continuam.`
                : "O plano será removido do checkout definitivamente."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-6">
            <Button variant="outline" onClick={() => setExcluindo(null)}>Voltar</Button>
            <Button
              variant="destructive"
              disabled={ocupado}
              onClick={() => startTransition(async () => {
                const r = await enviar<{ desativado?: boolean }>(`/planos/${excluindo!.id}`, "DELETE");
                setMsg(r.desativado ? `${excluindo!.nome} foi desativado.` : `${excluindo!.nome} foi excluído.`);
                setExcluindo(null);
                router.refresh();
              })}
            >
              {excluindo && excluindo._count.clientes > 0 ? "Desativar plano" : "Excluir plano"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}

function Vazio({ icone, titulo, texto }: { icone: React.ReactNode; titulo: string; texto: string }) {
  return (
    <div className="flex flex-col items-center gap-2.5 px-5 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-accent text-primary [&_svg]:size-5.5">{icone}</span>
      <div className="font-semibold">{titulo}</div>
      <p className="max-w-105 text-sm text-muted-foreground">{texto}</p>
    </div>
  );
}

function ProdutoDialog({ produto, fechar, salvo }: { produto: Produto | "novo" | null; fechar: () => void; salvo: (m: string) => void }) {
  const editar = produto && produto !== "novo" ? produto : null;
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();
  return (
    <Dialog open={produto !== null} onOpenChange={(o) => { if (!o) { setErro(null); fechar(); } }}>
      <DialogContent>
        <form
          key={editar?.id ?? "novo"}
          onSubmit={(e) => {
            e.preventDefault();
            const nome = String(new FormData(e.currentTarget).get("nome") ?? "");
            setErro(null);
            startTransition(async () => {
              try {
                if (editar) await enviar(`/produtos/${editar.id}`, "PATCH", { nome });
                else await enviar("/produtos", "POST", { nome });
                salvo(editar ? `Produto renomeado para ${nome}.` : `Produto ${nome} criado. Agora crie os planos dele.`);
              } catch (err) {
                setErro(err instanceof Error ? err.message : "Erro ao salvar");
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{editar ? "Renomear produto" : "Novo produto"}</DialogTitle>
            <DialogDescription>Agrupa os planos na Gestão, nos filtros e nos relatórios.</DialogDescription>
          </DialogHeader>
          <div className="mx-6 mt-5 flex flex-col gap-4">
            <Label>
              Nome do produto
              <Input name="nome" defaultValue={editar?.nome ?? ""} required minLength={2} maxLength={60} placeholder="Ex.: Assinatura" autoFocus />
            </Label>
            {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}
          </div>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
            <Button type="submit" disabled={salvando}>{editar ? "Salvar" : "Criar produto"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PlanoDialog({ plano, produtos, fechar, salvo }: {
  plano: Plano | "novo" | null;
  produtos: Produto[];
  fechar: () => void;
  salvo: (msg: string) => void;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();
  const editar = plano && plano !== "novo" ? plano : null;

  return (
    <Dialog open={plano !== null} onOpenChange={(o) => { if (!o) { setErro(null); fechar(); } }}>
      <DialogContent>
        <form
          key={editar?.id ?? "novo"}
          className="flex flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const body = {
              produtoId: f.get("produtoId"),
              nome: f.get("nome"),
              descricao: f.get("descricao") || undefined,
              valor: f.get("valor"),
              periodicidade: f.get("periodicidade"),
              ativo: f.get("ativo") === "on",
            };
            setErro(null);
            startTransition(async () => {
              try {
                if (editar) await enviar(`/planos/${editar.id}`, "PATCH", body);
                else await enviar("/planos", "POST", body);
                salvo(editar ? `${body.nome} atualizado.` : `${body.nome} criado e disponível no checkout.`);
              } catch (err) {
                setErro(err instanceof Error ? err.message : "Erro ao salvar");
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{editar ? "Editar plano" : "Novo plano"}</DialogTitle>
            <DialogDescription>{editar ? editar.nome : "Cadastre um plano para vender no checkout."}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 px-6 py-5">
            <Label>
              Produto
              <NativeSelect name="produtoId" required defaultValue={editar?.produtoId ?? produtos[0]?.id}>
                {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </NativeSelect>
              <span className="text-xs font-normal text-muted-foreground">Agrupa os planos parecidos (ex.: Assinatura, Consultoria).</span>
            </Label>
            <Label>Nome do plano<Input name="nome" required minLength={2} defaultValue={editar?.nome} placeholder="Ex.: Plano Ouro" /></Label>
            <Label>Descrição<Textarea name="descricao" defaultValue={editar?.descricao ?? ""} placeholder="O que o plano cobre e para quem é indicado" /></Label>
            <div className="grid grid-cols-2 gap-3">
              <Label>
                Valor (R$)
                <Input
                  name="valor"
                  required
                  inputMode="decimal"
                  pattern="[0-9]+([.,][0-9]{1,2})?"
                  title="Use o formato 59,90"
                  defaultValue={editar ? editar.valor.toFixed(2).replace(".", ",") : ""}
                  placeholder="0,00"
                />
              </Label>
              <Label>
                Periodicidade
                <NativeSelect name="periodicidade" defaultValue={editar?.periodicidade ?? "MENSAL"}>
                  {Object.entries(PERIODO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </NativeSelect>
              </Label>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
              <input type="checkbox" name="ativo" defaultChecked={editar?.ativo ?? true} className="size-4.5 accent-primary" />
              Disponível no checkout
            </label>
            {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
            <Button type="submit" disabled={salvando}>{editar ? "Salvar" : "Criar plano"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

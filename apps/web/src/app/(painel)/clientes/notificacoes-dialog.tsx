"use client";

import { useEffect, useState, useTransition } from "react";
import { BellOffIcon, LoaderCircleIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { CANAIS, DIAS_NOTIFICACAO, EVENTO_NOTIFICACAO, rotuloDias } from "@/lib/notificacoes";
import type { NotificacaoAsaas, NotificacoesCliente } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Tabela de avisos (evento × canal). Usada na ficha do cliente e no padrão em Gestão. */
export function TabelaNotificacoes({
  itens,
  editavel,
  mudar,
  desligadas,
}: {
  itens: Omit<NotificacaoAsaas, "id">[];
  editavel: boolean;
  mudar?: (i: number, campo: keyof NotificacaoAsaas, valor: boolean | number) => void;
  desligadas?: boolean;
}) {
  return (
    <div className={cn("overflow-x-auto rounded-xl border", desligadas && "opacity-50")}>
      <table className="w-full min-w-150 text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">Aviso</th>
            <th className="px-2 py-2 text-center font-medium">Ligado</th>
            {CANAIS.map((c) => <th key={c.campo} className="whitespace-nowrap px-2 py-2 text-center font-medium">{c.nome}</th>)}
            <th className="px-3 py-2 font-medium">Quando</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {itens.map((n, i) => {
            const ev = EVENTO_NOTIFICACAO[n.evento] ?? { nome: n.evento, dica: "" };
            const opcoes = DIAS_NOTIFICACAO[n.evento];
            return (
              <tr key={`${n.evento}-${n.ordem}`} className={cn(!n.ativo && "text-muted-foreground")}>
                <td className="px-3 py-2">
                  <div className="font-medium">{ev.nome}</div>
                  <div className="text-xs text-muted-foreground">{ev.dica}</div>
                </td>
                <td className="px-2 py-2 text-center">
                  <input
                    type="checkbox"
                    aria-label={`${ev.nome}: ligado`}
                    checked={n.ativo}
                    disabled={!editavel}
                    onChange={(e) => mudar?.(i, "ativo", e.target.checked)}
                    className="size-4.5 accent-primary"
                  />
                </td>
                {CANAIS.map((c) => (
                  <td key={c.campo} className="px-2 py-2 text-center">
                    {(c.campo === "whatsapp" || c.campo === "voz") && n.canais && !n.canais[c.campo] ? (
                      <span className="text-xs text-muted-foreground" title="O Asaas não oferece este canal neste aviso">—</span>
                    ) : (
                    <input
                      type="checkbox"
                      aria-label={`${ev.nome}: ${c.nome}`}
                      checked={n[c.campo]}
                      disabled={!editavel || !n.ativo}
                      onChange={(e) => mudar?.(i, c.campo, e.target.checked)}
                      className="size-4.5 accent-primary"
                    />
                    )}
                  </td>
                ))}
                <td className="px-3 py-2">
                  {opcoes ? (
                    editavel ? (
                      <NativeSelect
                        aria-label={`${ev.nome}: quando`}
                        value={n.dias}
                        disabled={!n.ativo}
                        onChange={(e) => mudar?.(i, "dias", Number(e.target.value))}
                        className="h-9 min-w-48"
                      >
                        {[...new Set([...opcoes, n.dias])].sort((a, b) => a - b).map((d) => (
                          <option key={d} value={d}>{rotuloDias(n.evento, d)}</option>
                        ))}
                      </NativeSelect>
                    ) : (
                      <span className="text-xs">{rotuloDias(n.evento, n.dias)}</span>
                    )
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Avisos automáticos do Asaas para um cliente: lê e altera direto no Asaas. */
export function NotificacoesDialog({ aberto, fechar, clienteId, nome, admin }: {
  aberto: boolean;
  fechar: () => void;
  clienteId: string;
  nome: string;
  admin: boolean;
}) {
  const [dados, setDados] = useState<NotificacoesCliente | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, startTransition] = useTransition();

  useEffect(() => {
    if (!aberto) return;
    setDados(null);
    setErro(null);
    setMsg(null);
    api<NotificacoesCliente>(`/clientes/${clienteId}/notificacoes`).then(setDados).catch((e: Error) => setErro(e.message));
  }, [aberto, clienteId]);

  const mudar = (i: number, campo: keyof NotificacaoAsaas, valor: boolean | number) =>
    setDados((d) => (d ? { ...d, notificacoes: d.notificacoes.map((n, k) => (k === i ? { ...n, [campo]: valor } : n)) } : d));

  const executar = (fn: () => Promise<string>) =>
    startTransition(async () => {
      setErro(null);
      setMsg(null);
      try {
        setMsg(await fn());
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Erro inesperado");
      }
    });

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Notificações do Asaas · {nome}</DialogTitle>
          <DialogDescription>
            Avisos automáticos que o Asaas manda para este cliente. A configuração é lida e gravada direto no Asaas.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto px-6 py-5">
          {!dados && !erro && <p className="py-8 text-center text-sm text-muted-foreground">Buscando no Asaas…</p>}
          {dados && (
            <>
              <label className="flex items-start gap-3 rounded-xl bg-background p-4 text-sm">
                <input
                  type="checkbox"
                  checked={dados.ativas}
                  disabled={!admin}
                  onChange={(e) => setDados({ ...dados, ativas: e.target.checked })}
                  className="mt-0.5 size-4.5 accent-primary"
                />
                <span>
                  <span className="font-semibold">Enviar avisos do Asaas para este cliente</span>
                  <span className="block text-xs text-muted-foreground">
                    Chave geral. Desligada, o cliente não recebe nenhum aviso, mesmo com os itens abaixo marcados.
                  </span>
                </span>
              </label>
              {!dados.ativas && (
                <p className="flex items-center gap-2 text-sm text-warning-foreground"><BellOffIcon className="size-4" aria-hidden="true" />Avisos desligados para este cliente.</p>
              )}
              <TabelaNotificacoes itens={dados.notificacoes} editavel={admin} mudar={mudar} desligadas={!dados.ativas} />
              <p className="text-xs text-muted-foreground">
                SMS, WhatsApp e voz podem ter custo por envio no Asaas (confira na sua tabela de taxas). As mudanças valem para os próximos avisos.
                {!admin && " Apenas administradores podem alterar."}
              </p>
            </>
          )}
          {msg && <p role="status" className="rounded-xl bg-success px-4 py-3 text-sm text-success-foreground">{msg}</p>}
          {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}
        </div>

        <DialogFooter className="flex-wrap">
          {admin && dados && (
            <Button
              variant="outline"
              className="mr-auto"
              disabled={ocupado}
              title="Salva esta configuração (como está no Asaas) como padrão em Gestão → Notificações"
              onClick={() =>
                executar(async () => {
                  await enviar(`/clientes/${clienteId}/notificacoes/padrao`, "POST");
                  return "Configuração deste cliente salva como padrão. Veja em Gestão → Notificações.";
                })
              }
            >
              Usar como padrão
            </Button>
          )}
          <Button variant="outline" onClick={fechar}>Fechar</Button>
          {admin && dados && (
            <Button
              disabled={ocupado}
              onClick={() =>
                executar(async () => {
                  const r = await enviar<NotificacoesCliente & { alteradas: number }>(`/clientes/${clienteId}/notificacoes`, "PUT", dados);
                  setDados({ ativas: r.ativas, notificacoes: r.notificacoes });
                  return r.alteradas ? `${r.alteradas} aviso(s) alterado(s) no Asaas.` : "Salvo no Asaas.";
                })
              }
            >
              {ocupado && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
              Salvar no Asaas
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

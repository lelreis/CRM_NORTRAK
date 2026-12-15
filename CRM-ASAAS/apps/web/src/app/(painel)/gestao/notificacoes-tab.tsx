"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { BellIcon, LoaderCircleIcon, TriangleAlertIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { data } from "@/lib/format";
import type { PadraoNotificacoes } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EstadoVazio } from "@/components/shared";
import { TabelaNotificacoes } from "../clientes/notificacoes-dialog";

/** Gestão → Notificações: padrão dos avisos do Asaas e aplicação em massa. */
export function NotificacoesTab({ inicial }: { inicial: PadraoNotificacoes }) {
  const [p, setP] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, startTransition] = useTransition();
  const rodando = p.aplicacao?.situacao === "EXECUTANDO";

  const atualizar = useCallback(() => api<PadraoNotificacoes>("/configuracoes/notificacoes").then(setP).catch(() => {}), []);
  // acompanha a aplicação em massa enquanto roda
  useEffect(() => {
    if (!rodando) return;
    const t = setInterval(atualizar, 2000);
    return () => clearInterval(t);
  }, [rodando, atualizar]);

  const executar = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      setErro(null);
      try {
        await fn();
        await atualizar();
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Erro inesperado");
      }
    });

  if (!p.regras) {
    return (
      <Card className="p-6">
        <EstadoVazio
          icone={<BellIcon aria-hidden="true" />}
          titulo="Nenhum padrão de notificações salvo"
          texto="Abra a ficha de um cliente, clique em Notificações, deixe os avisos do jeito que quer e use “Usar como padrão”."
        />
      </Card>
    );
  }

  const a = p.aplicacao;
  return (
    <Card className="flex flex-col gap-5 p-6">
      <div>
        <h2 className="font-serif text-lg font-semibold">Padrão de notificações</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Avisos automáticos que o Asaas manda aos clientes. Modelo: <strong className="text-foreground">{p.modelo ?? "—"}</strong>
          {p.atualizadoEm ? ` · salvo em ${data(p.atualizadoEm)}${p.usuario ? ` por ${p.usuario}` : ""}` : ""}. Para mudar, ajuste um cliente e use “Usar como padrão” na ficha dele.
        </p>
      </div>

      <TabelaNotificacoes itens={p.regras} editavel={false} />

      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={p.aplicarNovos}
          disabled={ocupado}
          onChange={(e) => executar(() => enviar("/configuracoes/notificacoes", "PUT", { aplicarNovos: e.target.checked }))}
          className="mt-0.5 size-4.5 accent-primary"
        />
        <span>
          Aplicar automaticamente nos clientes criados pelo CRM
          <span className="block text-xs text-muted-foreground">Vale também para “Enviar ao Asaas”. Com ASAAS_NOTIFICACOES=false no .env.asaas, clientes novos continuam nascendo com os avisos desligados.</span>
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-3 border-t pt-5">
        <Button variant="outline" disabled={ocupado || rodando} onClick={() => setConfirmar(true)}>
          {rodando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
          Aplicar a todos os clientes
        </Button>
        {a && (
          <span role="status" className="text-sm text-muted-foreground">
            {a.situacao === "EXECUTANDO"
              ? `Aplicando… ${a.feitos} de ${a.total} clientes`
              : a.situacao === "CONCLUIDA"
                ? `Última aplicação: ${a.total} clientes conferidos, ${a.alterados} alterados${a.falhas ? `, ${a.falhas} com falha` : ""}.`
                : `Falhou: ${a.erro}`}
          </span>
        )}
      </div>
      {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}

      <Dialog open={confirmar} onOpenChange={setConfirmar}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Aplicar o padrão a todos os clientes?</DialogTitle>
            <DialogDescription>O CRM altera os avisos de cada cliente direto no Asaas, um por vez.</DialogDescription>
          </DialogHeader>
          <div className="mx-6 mt-5 flex gap-3 rounded-xl border border-[#F4DDB3] bg-[#FFF8EC] p-4 text-sm">
            <TriangleAlertIcon className="mt-0.5 size-4.5 shrink-0 text-warning-foreground" aria-hidden="true" />
            <ul className="flex list-disc flex-col gap-1 pl-4">
              <li>Substitui o que estiver configurado em cada cliente (inclusive ajustes feitos um a um).</li>
              <li>Não liga a chave geral de quem está com os avisos desligados.</li>
              <li>Com muitos clientes pode levar alguns minutos; dá para continuar usando o CRM.</li>
            </ul>
          </div>
          <DialogFooter className="mt-6">
            <Button variant="outline" onClick={() => setConfirmar(false)}>Voltar</Button>
            <Button
              disabled={ocupado}
              onClick={() => { setConfirmar(false); executar(() => enviar("/configuracoes/notificacoes/aplicar-todos", "POST")); }}
            >
              Aplicar a todos
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

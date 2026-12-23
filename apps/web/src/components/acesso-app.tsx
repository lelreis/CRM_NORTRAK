"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LockIcon, LockOpenIcon, TriangleAlertIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { brl } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Resultado = { total: number; jaEstavam: number; alterados: string[]; falhas: { nome: string; erro: string }[] };

/** Botão "Inativar / Reativar acesso ao app", sempre com confirmação. Só o login no app muda; o rastreamento continua. */
export function AcessoAppBotao({ clienteId, nome, acao, usuarios, inadimplente, feito, compacto }: {
  clienteId: string; nome?: string; acao: "inativar" | "reativar"; usuarios: number; inadimplente?: boolean; feito?: () => void; compacto?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [r, setR] = useState<Resultado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const inativar = acao === "inativar";

  const confirmar = () =>
    iniciar(async () => {
      setErro(null);
      try {
        setR(await enviar<Resultado>(`/clientes/${clienteId}/acesso-app`, "POST", { acao }));
        feito?.();
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Erro inesperado");
      }
    });

  return (
    <>
      <Button size="sm" variant={inativar ? "outline-destructive" : "outline"} className={compacto ? "h-8" : undefined} onClick={() => { setR(null); setErro(null); setAberto(true); }}>
        {inativar ? <LockIcon aria-hidden="true" /> : <LockOpenIcon aria-hidden="true" />}
        {inativar ? "Inativar acesso ao app" : "Reativar acesso ao app"}
      </Button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{inativar ? "Inativar" : "Reativar"} o acesso ao app{nome ? ` de ${nome}` : ""}?</DialogTitle>
            <DialogDescription>
              {inativar
                ? `${usuarios} usuário(s) deixam de entrar no app da Softruck. Os veículos continuam sendo rastreados normalmente, e a empresa segue vendo tudo na Softruck.`
                : `${usuarios} usuário(s) voltam a entrar no app da Softruck.`}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 px-6 py-5 text-sm">
            {inativar && !inadimplente && !r && (
              <p className="flex gap-2 rounded-xl bg-warning px-4 py-3 text-warning-foreground">
                <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                Este cliente não está inadimplente no CRM. Confirme que é isso mesmo.
              </p>
            )}
            {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">{erro}</p>}
            {r && (
              <div role="status" className={`rounded-xl px-4 py-3 ${r.falhas.length ? "bg-warning text-warning-foreground" : "bg-success text-success-foreground"}`}>
                {r.alterados.length} usuário(s) {inativar ? "inativado(s)" : "reativado(s)"}
                {r.jaEstavam > 0 ? ` · ${r.jaEstavam} já estava(m) assim` : ""}.
                {r.falhas.length > 0 && (
                  <ul className="mt-2 list-disc pl-5 text-foreground">{r.falhas.map((f) => <li key={f.nome}>{f.nome}: {f.erro}</li>)}</ul>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)}>{r ? "Fechar" : "Cancelar"}</Button>
            {!r && (
              <Button variant={inativar ? "destructive" : "default"} disabled={ocupado} onClick={confirmar}>
                {ocupado ? "Aguarde…" : inativar ? "Inativar acesso" : "Reativar acesso"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

type Pendencias = {
  inadimplentesComAcesso: { id: string; nome: string; usuariosAtivos: number; emAberto: number; diasAtraso: number }[];
  emDiaSemAcesso: { id: string; nome: string; usuariosInativos: number }[];
};

/** Aviso na tela Clientes: inadimplentes que ainda acessam o app, e clientes em dia que estão sem acesso. */
export function PendenciasAcessoApp({ admin }: { admin: boolean }) {
  const router = useRouter();
  const [p, setP] = useState<Pendencias | null>(null);
  const carregar = () => api<Pendencias>("/softruck/pendencias-acesso").then(setP).catch(() => {});

  useEffect(() => {
    if (admin) carregar();
  }, [admin]);

  if (!admin || !p || (p.inadimplentesComAcesso.length === 0 && p.emDiaSemAcesso.length === 0)) return null;
  const feito = () => { carregar(); router.refresh(); };

  return (
    <Card className="flex flex-col gap-4 p-4">
      {p.inadimplentesComAcesso.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold">
            Inadimplentes com acesso ao app <span className="font-normal text-muted-foreground">({p.inadimplentesComAcesso.length})</span>
          </h2>
          <p className="text-xs text-muted-foreground">Nada é feito sozinho: inative só depois de conferir.</p>
          <ul className="mt-2 divide-y rounded-xl border">
            {p.inadimplentesComAcesso.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.nome}</span>
                  <span className="text-xs text-muted-foreground">{brl(c.emAberto)} em aberto · {c.diasAtraso} dia(s) de atraso</span>
                </span>
                <Badge variant="secondary">{c.usuariosAtivos} usuário(s)</Badge>
                <AcessoAppBotao compacto clienteId={c.id} nome={c.nome} acao="inativar" usuarios={c.usuariosAtivos} inadimplente feito={feito} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {p.emDiaSemAcesso.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold">
            Em dia, mas sem acesso ao app <span className="font-normal text-muted-foreground">({p.emDiaSemAcesso.length})</span>
          </h2>
          <p className="text-xs text-muted-foreground">Pagaram e continuam com o acesso inativado.</p>
          <ul className="mt-2 divide-y rounded-xl border">
            {p.emDiaSemAcesso.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{c.nome}</span>
                <AcessoAppBotao compacto clienteId={c.id} nome={c.nome} acao="reativar" usuarios={c.usuariosInativos} feito={feito} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </Card>
  );
}
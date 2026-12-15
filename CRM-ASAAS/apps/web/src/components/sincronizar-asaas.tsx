"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, LoaderCircleIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Progresso = {
  situacao: "EXECUTANDO" | "CONCLUIDA" | "FALHOU";
  etapa: "clientes" | "assinaturas" | "cobrancas" | "status" | "fim";
  iniciadaEm: string;
  concluidaEm: string | null;
  clientes: { lidos: number; total: number | null; novos: number; atualizados: number; vinculadosPorCpf: number; semCpfPorDuplicidade: number };
  assinaturas: { lidas: number; total: number | null; novas: number; atualizadas: number; semCliente: number; semPlano: number; removidas: number };
  cobrancas: { lidas: number; total: number | null; novas: number; atualizadas: number; semCliente: number };
  statusRecalculados: number;
  erro: string | null;
};
type Status = { progresso: Progresso | null; ultima?: { situacao: string; concluidaEm: string | null; iniciadaEm: string } | null };

const dataHora = (v: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(v));

/** Botão "Sincronizar com Asaas": importa clientes e cobranças do Asaas para o CRM, com progresso ao vivo. */
export function SincronizarAsaas({ admin }: { admin: boolean }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [p, setP] = useState<Progresso | null>(null);
  const [ultima, setUltima] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const parar = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };

  const acompanhar = useCallback(() => {
    parar();
    timer.current = setInterval(async () => {
      try {
        const s = await api<Status>("/asaas/sincronizacao");
        if (s.progresso) setP(s.progresso);
        if (!s.progresso || s.progresso.situacao !== "EXECUTANDO") {
          parar();
          router.refresh();
        }
      } catch { /* tenta de novo no próximo ciclo */ }
    }, 1000);
  }, [router]);

  useEffect(() => {
    api<Status>("/asaas/sincronizacao")
      .then((s) => {
        if (s.progresso?.situacao === "EXECUTANDO") { setP(s.progresso); acompanhar(); }
        const fim = s.progresso?.concluidaEm ?? s.ultima?.concluidaEm;
        if (fim) setUltima(dataHora(fim));
      })
      .catch(() => {});
    return parar;
  }, [acompanhar]);

  async function iniciar() {
    setErro(null);
    setAberto(true);
    try {
      const r = await enviar<{ progresso: Progresso }>("/asaas/sincronizacao", "POST");
      setP(r.progresso);
      acompanhar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível iniciar");
    }
  }

  const rodando = p?.situacao === "EXECUTANDO";
  const pct = (a: number, t: number | null) => (t ? Math.min(100, Math.round((a / t) * 100)) : 0);

  return (
    <>
      {ultima && !rodando && <span className="text-xs text-muted-foreground">Última sincronização: {ultima}</span>}
      {admin && (
        <Button variant="outline" onClick={rodando ? () => setAberto(true) : iniciar}>
          <RefreshCwIcon className={rodando ? "animate-spin" : undefined} aria-hidden="true" />
          {rodando ? "Sincronizando…" : "Sincronizar com Asaas"}
        </Button>
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sincronização com o Asaas</DialogTitle>
            <DialogDescription>
              Traz os clientes e o histórico de cobranças do Asaas para o CRM. Só lê do Asaas, nada é alterado lá.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-5 px-6 py-5">
            {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}
            {p && (
              <>
                <Barra titulo="Clientes" atual={p.clientes.lidos} total={p.clientes.total} pct={pct(p.clientes.lidos, p.clientes.total)} ativo={p.etapa === "clientes"} feito={p.etapa !== "clientes"} />
                <Barra titulo="Assinaturas" atual={p.assinaturas.lidas} total={p.assinaturas.total} pct={pct(p.assinaturas.lidas, p.assinaturas.total)} ativo={p.etapa === "assinaturas"} feito={["cobrancas", "status", "fim"].includes(p.etapa)} />
                <Barra titulo="Cobranças" atual={p.cobrancas.lidas} total={p.cobrancas.total} pct={pct(p.cobrancas.lidas, p.cobrancas.total)} ativo={p.etapa === "cobrancas"} feito={p.etapa === "status" || p.etapa === "fim"} />

                {p.situacao === "FALHOU" && (
                  <p role="alert" className="flex gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
                    <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    {p.erro}. O que já foi importado foi mantido; pode sincronizar de novo.
                  </p>
                )}

                {p.situacao !== "EXECUTANDO" && (
                  <dl className="grid grid-cols-2 gap-3 rounded-xl bg-background p-4 text-sm">
                    <Item rotulo="Clientes novos no CRM" valor={p.clientes.novos} />
                    <Item rotulo="Clientes atualizados" valor={p.clientes.atualizados} />
                    <Item rotulo="Ligados pelo CPF/CNPJ" valor={p.clientes.vinculadosPorCpf} />
                    <Item rotulo="Status recalculados" valor={p.statusRecalculados} />
                    <Item rotulo="Assinaturas novas" valor={p.assinaturas.novas} />
                    <Item rotulo="Assinaturas atualizadas" valor={p.assinaturas.atualizadas} />
                    <Item rotulo="Cobranças novas" valor={p.cobrancas.novas} />
                    <Item rotulo="Cobranças atualizadas" valor={p.cobrancas.atualizadas} />
                    {p.assinaturas.semPlano > 0 && (
                      <p className="col-span-2 text-xs text-warning-foreground">
                        {p.assinaturas.semPlano} assinatura(s) ainda sem plano do CRM. Ligue as descrições em{" "}
                        <a href="/gestao" className="font-medium underline">Gestão → Planos do Asaas</a>.
                      </p>
                    )}
                    {p.clientes.semCpfPorDuplicidade > 0 && (
                      <p className="col-span-2 text-xs text-warning-foreground">
                        {p.clientes.semCpfPorDuplicidade} cliente(s) com CPF/CNPJ repetido no Asaas foram importados sem o documento (veja as observações deles).
                      </p>
                    )}
                  </dl>
                )}
              </>
            )}
          </div>

          <DialogFooter>
            <Button onClick={() => setAberto(false)}>{rodando ? "Continuar em segundo plano" : "Fechar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Barra({ titulo, atual, total, pct, ativo, feito }: { titulo: string; atual: number; total: number | null; pct: number; ativo: boolean; feito: boolean }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 font-medium">
          {feito ? <CheckIcon className="size-4 text-success-foreground" aria-hidden="true" /> : ativo ? <LoaderCircleIcon className="size-4 animate-spin text-primary" aria-hidden="true" /> : <span className="size-4" />}
          {titulo}
        </span>
        <span className="tabular-nums text-muted-foreground">{atual}{total != null ? ` de ${total}` : ""}</span>
      </div>
      <div className="h-2 rounded bg-muted" role="progressbar" aria-label={titulo} aria-valuenow={feito ? 100 : pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded bg-primary transition-[width]" style={{ width: `${feito ? 100 : pct}%` }} />
      </div>
    </div>
  );
}

function Item({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="text-lg font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircleIcon, RadarIcon, TriangleAlertIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { dataHora } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Resumo = {
  duracaoSegundos: number;
  softruck: {
    empresasClientes: number;
    empresasLigadasAoCrm: number;
    usuariosPessoaFisica: number;
    usuariosPessoaFisicaLigadosAoCrm: number;
    veiculos: number;
    veiculosComRastreador: number;
    dispositivos: number;
    dispositivosEmUso: number;
    chips: number;
  };
  crm: { clientesComCpfCnpj: number; ligadosASoftruck: number; semCadastroNaSoftruck: number };
};
type Importacao = { situacao: "EXECUTANDO" | "CONCLUIDA" | "FALHOU"; etapa: string; resumo: Resumo | null; erro: string | null };
type Status = { ativo: boolean; importacao: Importacao | null; ultimaEm: string | null };

/** Botão "Sincronizar com Softruck": só lê da Softruck e atualiza veículos, rastreadores e chips no CRM. */
export function SincronizarSoftruck({ admin }: { admin: boolean }) {
  const router = useRouter();
  const [s, setS] = useState<Status | null>(null);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const parar = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  const acompanhar = useCallback(() => {
    parar();
    timer.current = setInterval(async () => {
      try {
        const r = await api<Status>("/softruck/importacao");
        setS(r);
        if (r.importacao?.situacao !== "EXECUTANDO") { parar(); router.refresh(); }
      } catch { /* tenta de novo */ }
    }, 2000);
  }, [router]);

  useEffect(() => {
    api<Status>("/softruck/importacao")
      .then((r) => { setS(r); if (r.importacao?.situacao === "EXECUTANDO") acompanhar(); })
      .catch(() => {});
    return parar;
  }, [acompanhar]);

  if (!s?.ativo) return null; // integração desligada nesta empresa

  async function iniciar() {
    setErro(null);
    setAberto(true);
    try {
      const r = await enviar<{ importacao: Importacao }>("/softruck/importacao", "POST");
      setS((x) => (x ? { ...x, importacao: r.importacao } : x));
      acompanhar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível iniciar");
    }
  }

  const imp = s.importacao;
  const rodando = imp?.situacao === "EXECUTANDO";
  const r = imp?.resumo;

  return (
    <>
      {admin && (
        <Button variant="outline" onClick={rodando ? () => setAberto(true) : iniciar} title={s.ultimaEm ? `Última: ${dataHora(s.ultimaEm)}` : undefined}>
          {rodando ? <LoaderCircleIcon className="animate-spin" aria-hidden="true" /> : <RadarIcon aria-hidden="true" />}
          {rodando ? "Sincronizando…" : "Sincronizar com Softruck"}
        </Button>
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sincronização com a Softruck</DialogTitle>
            <DialogDescription>
              Traz veículos, rastreadores, chips e usuários da Softruck e liga aos clientes do CRM pelo CPF/CNPJ. Só lê, nada é alterado na Softruck. Leva de 1 a 2 minutos.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 px-6 py-5">
            {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}
            {rodando && (
              <p className="flex items-center gap-2 text-sm" role="status">
                <LoaderCircleIcon className="size-4 animate-spin text-primary" aria-hidden="true" />
                {imp.etapa}
              </p>
            )}
            {imp?.situacao === "FALHOU" && (
              <p role="alert" className="flex gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {imp.erro}. Nada foi gravado pela metade; pode tentar de novo.
              </p>
            )}
            {r && (
              <dl className="grid grid-cols-2 gap-3 rounded-xl bg-background p-4 text-sm">
                <Item rotulo="Veículos" valor={r.softruck.veiculos} extra={`${r.softruck.veiculosComRastreador} com rastreador`} />
                <Item rotulo="Rastreadores" valor={r.softruck.dispositivos} extra={`${r.softruck.dispositivos - r.softruck.dispositivosEmUso} livres`} />
                <Item rotulo="Clientes do CRM ligados" valor={r.crm.ligadosASoftruck} extra={`de ${r.crm.clientesComCpfCnpj} com CPF/CNPJ`} />
                <Item rotulo="Chips" valor={r.softruck.chips} />
                {r.crm.semCadastroNaSoftruck > 0 && (
                  <p className="col-span-2 text-xs text-warning-foreground">
                    {r.crm.semCadastroNaSoftruck} cliente(s) do CRM sem cadastro na Softruck, ou com CPF/CNPJ diferente nos dois sistemas.
                  </p>
                )}
              </dl>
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

function Item({ rotulo, valor, extra }: { rotulo: string; valor: number; extra?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="text-lg font-semibold tabular-nums">{valor}</dd>
      {extra && <dd className="text-xs text-muted-foreground">{extra}</dd>}
    </div>
  );
}
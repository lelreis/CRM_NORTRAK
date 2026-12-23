"use client";

import { useCallback, useEffect, useState } from "react";
import { CarIcon, CpuIcon, SmartphoneIcon, UsersIcon } from "lucide-react";
import { api } from "@/lib/api";
import { data } from "@/lib/format";
import type { StatusCliente } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { AcessoAppBotao } from "@/components/acesso-app";

type Rastreamento = {
  ativo: boolean;
  tipo: "empresa" | "pessoa" | null;
  ultimaEm: string | null;
  conta?: { nome: string; inativoEm: string | null };
  veiculos: {
    id: string;
    placa: string | null;
    descricao: string;
    cor: string | null;
    tipo: string | null;
    inativoEm: string | null;
    rastreadores: { id: string; nome: string | null; imei: string | null; principal: boolean; chip: { numero: string | null; serial: string | null; operadora: string | null } | null }[];
    usuarios: string[];
  }[];
  usuarios: { id: string; nome: string; login: string | null; ativo: boolean }[];
  acesso?: { total: number; ativos: number };
};

/** Seção "Rastreamento · Softruck" da ficha do cliente. Só mostra; nada é enviado à Softruck. */
export function RastreamentoCliente({ clienteId, admin = false, status, alterado }: { clienteId: string; admin?: boolean; status?: StatusCliente; alterado?: () => void }) {
  const [r, setR] = useState<Rastreamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    setErro(null);
    api<Rastreamento>(`/clientes/${clienteId}/rastreamento`)
      .then(setR)
      .catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar o rastreamento"));
  }, [clienteId]);
  useEffect(() => { setR(null); carregar(); }, [carregar]);

  if (erro) return <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>;
  if (!r) return <p className="text-sm text-muted-foreground">Carregando rastreamento…</p>;
  if (!r.ativo && !r.tipo) return null; // empresa sem integração Softruck

  return (
    <section>
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 className="text-sm font-semibold">
          Rastreamento · Softruck <span className="whitespace-nowrap font-normal text-muted-foreground">({r.veiculos.length} veículo{r.veiculos.length === 1 ? "" : "s"})</span>
        </h3>
        {r.ultimaEm && <span className="text-xs text-muted-foreground">atualizado em {data(r.ultimaEm)}</span>}
      </div>

      {!r.tipo ? (
        <p className="rounded-xl border px-3.5 py-3 text-sm text-muted-foreground">
          Sem cadastro ligado na Softruck. A ligação é feita pelo CPF/CNPJ em “Sincronizar com Softruck”: confira se o documento é o mesmo nos dois sistemas.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {r.conta && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {r.tipo === "empresa" ? "Empresa" : "Usuário"} na Softruck: <span className="font-medium text-foreground">{r.conta.nome}</span>
              {r.conta.inativoEm && <Badge variant="destructive">inativo desde {data(r.conta.inativoEm)}</Badge>}
            </p>
          )}

          {r.acesso && r.acesso.total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-background px-3.5 py-2.5 text-sm">
              <span>
                Acesso ao app:{" "}
                {r.acesso.ativos === r.acesso.total ? (
                  <Badge variant="success">liberado</Badge>
                ) : r.acesso.ativos === 0 ? (
                  <Badge variant="destructive">inativado</Badge>
                ) : (
                  <Badge variant="warning">{r.acesso.ativos} de {r.acesso.total} usuários ativos</Badge>
                )}
              </span>
              {admin && (
                <AcessoAppBotao
                  clienteId={clienteId}
                  acao={r.acesso.ativos > 0 ? "inativar" : "reativar"}
                  usuarios={r.acesso.ativos > 0 ? r.acesso.ativos : r.acesso.total}
                  inadimplente={status === "INADIMPLENTE"}
                  feito={() => { carregar(); alterado?.(); }}
                />
              )}
            </div>
          )}

          {r.veiculos.length === 0 ? (
            <p className="rounded-xl border px-3.5 py-3 text-sm text-muted-foreground">Nenhum veículo ligado.</p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {r.veiculos.map((v) => (
                <li key={v.id} className="px-3.5 py-2.5 text-sm">
                  <div className="flex items-start gap-3">
                    <CarIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium tabular-nums">{v.placa ?? "sem placa"}</div>
                      <div className="text-xs text-muted-foreground">{[v.descricao, v.cor].filter(Boolean).join(" · ") || "—"}</div>
                    </div>
                    {v.inativoEm ? <Badge variant="secondary">Inativo</Badge> : v.rastreadores.length === 0 ? <Badge variant="warning">Sem rastreador</Badge> : null}
                  </div>
                  {v.rastreadores.map((d) => (
                    <div key={d.id} className="ml-7 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><CpuIcon className="size-3.5" aria-hidden="true" />IMEI <span className="font-medium tabular-nums text-foreground">{d.imei ?? "—"}</span></span>
                      {d.chip && (
                        <span className="flex items-center gap-1">
                          <SmartphoneIcon className="size-3.5" aria-hidden="true" />
                          Chip <span className="font-medium tabular-nums text-foreground">{d.chip.numero ?? d.chip.serial ?? "—"}</span>
                          {d.chip.operadora ? ` · ${d.chip.operadora}` : ""}
                        </span>
                      )}
                      {v.rastreadores.length > 1 && d.principal && <Badge variant="info">principal</Badge>}
                    </div>
                  ))}
                  {v.usuarios.length > 0 && (
                    <div className="ml-7 mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <UsersIcon className="size-3.5" aria-hidden="true" />App: {v.usuarios.join(", ")}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {r.tipo === "empresa" && r.usuarios.length > 0 && (
            <div>
              <h4 className="mb-1.5 text-xs font-semibold text-muted-foreground">Usuários com acesso ao app ({r.usuarios.length})</h4>
              <ul className="divide-y rounded-xl border">
                {r.usuarios.map((u) => (
                  <li key={u.id} className="flex items-center gap-3 px-3.5 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{u.nome}<span className="ml-1.5 text-xs text-muted-foreground">{u.login}</span></span>
                    <Badge variant={u.ativo ? "success" : "secondary"}>{u.ativo ? "Ativo" : "Inativo"}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
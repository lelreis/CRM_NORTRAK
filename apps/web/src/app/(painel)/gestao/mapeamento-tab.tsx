"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, SparklesIcon } from "lucide-react";
import { enviar } from "@/lib/api";
import { brl } from "@/lib/format";
import type { MapeamentoLinha } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type PlanoOpcao = { id: string; nome: string; valor: number; produto: { nome: string } };

/**
 * Liga cada descrição de assinatura encontrada no Asaas a um plano do CRM.
 * Vale para todas as assinaturas com essa descrição, agora e nas próximas sincronizações.
 */
export function MapeamentoTab({ linhas, planos }: { linhas: MapeamentoLinha[]; planos: PlanoOpcao[] }) {
  const router = useRouter();
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, startTransition] = useTransition();

  const nomePlano = (id: string | null) => planos.find((p) => p.id === id)?.nome ?? "—";
  const pendentes = linhas.filter((l) => !l.planoId);
  const comSugestao = pendentes.filter((l) => l.sugestaoPlanoId);
  const totais = useMemo(
    () => ({
      assinaturas: linhas.reduce((t, l) => t + l.assinaturas, 0),
      semPlano: pendentes.reduce((t, l) => t + l.assinaturas, 0),
    }),
    [linhas, pendentes],
  );

  const salvar = (l: MapeamentoLinha, planoId: string | null) =>
    startTransition(async () => {
      setSalvando(l.chave);
      setErro(null);
      try {
        const r = await enviar<{ assinaturas: number; clientes: number }>("/asaas/mapeamento-planos", "PUT", { chave: l.chave, planoId });
        setMsg(planoId ? `"${l.descricao?.trim() || l.chave}" → ${nomePlano(planoId)}: ${r.assinaturas} assinaturas, ${r.clientes} clientes atualizados.` : "Mapeamento removido.");
        router.refresh();
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Erro ao salvar");
      } finally {
        setSalvando(null);
      }
    });

  if (linhas.length === 0) {
    return (
      <Card className="px-5 py-12 text-center text-sm text-muted-foreground">
        Nenhuma assinatura importada ainda. Use <strong>Sincronizar com Asaas</strong> na tela de Clientes.
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-4">
        <div>
          <div className="text-sm font-semibold">
            {pendentes.length === 0 ? "Todas as descrições estão ligadas a um plano" : `${pendentes.length} descrições sem plano (${totais.semPlano.toLocaleString("pt-BR")} assinaturas)`}
          </div>
          <p className="text-[13px] text-muted-foreground">
            Escolha o plano do CRM para cada descrição de assinatura do Asaas. Vale para todos os clientes com essa descrição e para as próximas sincronizações.
          </p>
        </div>
        {comSugestao.length > 0 && (
          <Button
            disabled={ocupado}
            onClick={() =>
              startTransition(async () => {
                setErro(null);
                try {
                  const r = await enviar<{ descricoes: number; assinaturas: number }>("/asaas/mapeamento-planos/sugestoes", "POST");
                  setMsg(`Sugestões aplicadas: ${r.descricoes} descrições, ${r.assinaturas} assinaturas.`);
                  router.refresh();
                } catch (e) {
                  setErro(e instanceof Error ? e.message : "Erro ao aplicar");
                }
              })
            }
          >
            <SparklesIcon aria-hidden="true" />Aplicar {comSugestao.length} sugestões
          </Button>
        )}
      </div>

      {msg && <p role="status" className="rounded-xl bg-success px-4 py-3 text-sm text-success-foreground">{msg}</p>}
      {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}

      <Card className="overflow-hidden">
        <Table className="min-w-200">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Descrição no Asaas</TableHead>
              <TableHead>Valor</TableHead>
              <TableHead>Assinaturas</TableHead>
              <TableHead>Plano no CRM</TableHead>
              <TableHead className="text-right"><span className="sr-only">Ações</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.map((l) => {
              const valorSelecionado = escolha[l.chave] ?? l.planoId ?? l.sugestaoPlanoId ?? "";
              const mudou = valorSelecionado !== (l.planoId ?? "");
              return (
                <TableRow key={l.chave}>
                  <TableCell>
                    <div className="font-medium">{l.descricao?.trim() || <span className="italic text-muted-foreground">{l.chave}</span>}</div>
                    {!l.planoId && l.sugestaoPlanoId && <Badge variant="info" className="mt-1"><SparklesIcon aria-hidden="true" />Sugestão: {nomePlano(l.sugestaoPlanoId)}</Badge>}
                  </TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">
                    {l.valorMin === l.valorMax ? brl(l.valorMin) : `${brl(l.valorMin)} a ${brl(l.valorMax)}`}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {l.assinaturas.toLocaleString("pt-BR")}
                    <span className="text-xs text-muted-foreground"> ({l.ativas.toLocaleString("pt-BR")} ativas)</span>
                  </TableCell>
                  <TableCell>
                    <label className="sr-only" htmlFor={`plano-${l.chave}`}>Plano para {l.descricao?.trim() || l.chave}</label>
                    <NativeSelect
                      id={`plano-${l.chave}`}
                      value={valorSelecionado}
                      onChange={(e) => setEscolha((x) => ({ ...x, [l.chave]: e.target.value }))}
                      className="h-9 w-60 text-[13px]"
                    >
                      <option value="">Sem plano</option>
                      {planos.map((p) => (
                        <option key={p.id} value={p.id}>{p.nome} · {p.produto.nome} · {brl(p.valor)}</option>
                      ))}
                    </NativeSelect>
                  </TableCell>
                  <TableCell className="text-right">
                    {l.planoId && !mudou ? (
                      <Badge variant="success"><CheckIcon aria-hidden="true" />Ligado</Badge>
                    ) : (
                      <Button size="sm" disabled={ocupado || !mudou} onClick={() => salvar(l, valorSelecionado || null)}>
                        {salvando === l.chave ? "Salvando…" : "Salvar"}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

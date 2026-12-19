"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckIcon } from "lucide-react";
import { api } from "@/lib/api";
import { data, iniciais, mascaraCep, mascaraCpfCnpj, mascaraTelefone } from "@/lib/format";
import type { AsaasClienteDetalhe, AsaasClienteLista } from "@/lib/types";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Avatar } from "@/components/shared";

export function AsaasTabela({ clientes }: { clientes: AsaasClienteLista[] }) {
  const [selecionado, setSelecionado] = useState<string | null>(null);

  if (clientes.length === 0) {
    return <p className="px-4 py-12 text-center text-sm text-muted-foreground">Nenhum cliente encontrado no Asaas.</p>;
  }

  return (
    <>
      <Table className="min-w-190">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Cliente</TableHead>
            <TableHead>CPF/CNPJ</TableHead>
            <TableHead>Celular</TableHead>
            <TableHead>Cidade</TableHead>
            <TableHead>No CRM</TableHead>
            <TableHead>Criado no Asaas</TableHead>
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
                    <span className="block text-xs text-muted-foreground">{c.email ?? "sem e-mail"}</span>
                  </span>
                </button>
              </TableCell>
              <TableCell className="tabular-nums text-muted-foreground">{c.cpfCnpj ? mascaraCpfCnpj(c.cpfCnpj) : "—"}</TableCell>
              <TableCell className="text-muted-foreground">{c.celular ? mascaraTelefone(c.celular) : "—"}</TableCell>
              <TableCell className="text-muted-foreground">{c.cidade ? `${c.cidade}${c.uf ? `/${c.uf}` : ""}` : "—"}</TableCell>
              <TableCell>
                {c.removido ? (
                  <Badge variant="secondary">Removido no Asaas</Badge>
                ) : c.clienteCrmId ? (
                  <Badge variant="success"><CheckIcon aria-hidden="true" />Vinculado</Badge>
                ) : (
                  <Badge variant="secondary">Só no Asaas</Badge>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground">{data(c.criadoEm)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={selecionado !== null} onOpenChange={(o) => !o && setSelecionado(null)}>
        <DialogContent lado>{selecionado && <FichaAsaas id={selecionado} />}</DialogContent>
      </Dialog>
    </>
  );
}

function FichaAsaas({ id }: { id: string }) {
  const [c, setC] = useState<AsaasClienteDetalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setC(null);
    setErro(null);
    api<AsaasClienteDetalhe>(`/asaas/clientes/${id}`).then(setC).catch((e: Error) => setErro(e.message));
  }, [id]);

  if (!c) {
    return (
      <div className="p-6">
        <DialogTitle className="text-xl">{erro ? "Erro" : "Consultando o Asaas…"}</DialogTitle>
        <DialogDescription>{erro ?? id}</DialogDescription>
      </div>
    );
  }

  const linhas: [string, string | null][] = [
    ["CPF/CNPJ", c.cpfCnpj ? mascaraCpfCnpj(c.cpfCnpj) : null],
    ["Tipo", c.tipoPessoa === "JURIDICA" ? "Pessoa jurídica" : c.tipoPessoa === "FISICA" ? "Pessoa física" : null],
    ["Celular", c.celular ? mascaraTelefone(c.celular) : null],
    ["Telefone", c.telefone ? mascaraTelefone(c.telefone) : null],
    ["Endereço", [c.endereco && `${c.endereco}${c.numero ? `, ${c.numero}` : ""}`, c.complemento, c.bairro].filter(Boolean).join(" · ") || null],
    ["Cidade", c.cidade ? `${c.cidade}${c.uf ? `/${c.uf}` : ""}` : null],
    ["CEP", c.cep ? mascaraCep(c.cep) : null],
    ["Criado no Asaas", c.criadoEm ? data(c.criadoEm) : null],
    ["Notificações", c.notificacoesDesativadas ? "Desativadas" : "Ativas"],
    ["Referência externa", c.referenciaExterna],
  ];

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-center gap-3.5 pr-10">
        <Avatar iniciais={iniciais(c.nome)} className="size-13 bg-brand-noite text-base text-white" />
        <div className="min-w-0">
          <DialogTitle className="text-xl leading-tight">{c.nome}</DialogTitle>
          <DialogDescription className="break-all">{c.email ?? "sem e-mail"}</DialogDescription>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge variant="info">Somente leitura</Badge>
        <Badge variant="secondary">{c.id}</Badge>
        {c.removido && <Badge variant="secondary">Removido no Asaas</Badge>}
      </div>

      <dl className="grid gap-4 rounded-xl bg-background p-4">
        {linhas.map(([rotulo, valor]) => (
          <div key={rotulo}>
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className="text-sm font-medium">{valor || "—"}</dd>
          </div>
        ))}
        {c.observacoes && (
          <div><dt className="text-xs text-muted-foreground">Observações</dt><dd className="whitespace-pre-line text-sm">{c.observacoes}</dd></div>
        )}
      </dl>

      {c.clienteCrmId ? (
        <Button variant="outline" asChild><Link href={`/clientes?busca=${encodeURIComponent(c.cpfCnpj ?? c.nome)}`}>Abrir no CRM</Link></Button>
      ) : (
        <p className="rounded-xl border px-4 py-3 text-sm text-muted-foreground">Este cliente existe só no Asaas, ainda não está no CRM.</p>
      )}
    </div>
  );
}

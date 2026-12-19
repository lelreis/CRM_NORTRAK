"use client";

import { useEffect, useState, useTransition } from "react";
import { LoaderCircleIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { mascaraCep, mascaraCpfCnpj, mascaraTelefone } from "@/lib/format";
import type { ClienteCadastro, PadroesCobranca } from "@/lib/types";
import { useEmpresa } from "@/components/empresa-context";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Props = {
  aberto: boolean;
  fechar: () => void;
  /** cliente para editar; ausente = novo cliente */
  cliente?: (ClienteCadastro & { id: string; asaasCustomerId: string | null }) | null;
  salvo: (id: string, msg: string) => void;
};

/** Cadastro e edição de cliente. Salva primeiro no Asaas e depois no banco (feito pela API). */
export function ClienteFormDialog({ aberto, fechar, cliente, salvo }: Props) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();
  const editando = !!cliente;
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) { setErro(null); fechar(); } }}>
      <DialogContent className="max-w-2xl">
        <form
          key={cliente?.id ?? "novo"}
          className="flex flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            setErro(null);
            startTransition(async () => {
              try {
                const r = editando
                  ? await enviar<{ id: string; asaasPendente?: boolean }>(`/clientes/${cliente!.id}`, "PUT", f)
                  : await enviar<{ id: string; asaasPendente?: boolean }>("/clientes", "POST", f);
                salvo(
                  r.id,
                  editando
                    ? r.asaasPendente
                      ? "Cadastro atualizado. Este cliente ainda não está no Asaas."
                      : "Cadastro atualizado no CRM e no Asaas."
                    : "Cliente criado no CRM e no Asaas.",
                );
              } catch (err) {
                setErro(err instanceof Error ? err.message : "Erro ao salvar");
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{editando ? "Editar cliente" : "Novo cliente"}</DialogTitle>
            <DialogDescription>
              {editando && !cliente!.asaasCustomerId
                ? "Este cliente ainda não está no Asaas: as alterações ficam só no CRM."
                : "Os dados são gravados no Asaas e no CRM ao mesmo tempo."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 px-6 py-5 sm:grid-cols-6">
            <CamposCliente cliente={cliente} aberto={aberto} />
            {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive sm:col-span-6">{erro}</p>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
            <Button type="submit" disabled={salvando}>
              {salvando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
              {editando ? "Salvar alterações" : "Criar cliente"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}


type ClienteParaForm = (ClienteCadastro & { id: string; asaasCustomerId: string | null }) | null | undefined;

/**
 * Campos do cadastro de cliente (dados, origem, vendedor, endereço, grupo, observações).
 * Usado no "Novo/Editar cliente" e na tela "Nova venda". Ficam dentro de um grid de 6 colunas.
 */
export function CamposCliente({ cliente, aberto, celularObrigatorio }: {
  cliente: ClienteParaForm;
  aberto: boolean;
  /** na venda por telefone o celular é obrigatório (é para onde vai o link) */
  celularObrigatorio?: boolean;
}) {
  const editando = !!cliente;
  const { origens } = useEmpresa();
  const [vendedores, setVendedores] = useState<string[]>([]);
  useEffect(() => {
    if (aberto) api<string[]>("/clientes/vendedores").then(setVendedores).catch(() => {});
  }, [aberto]);
  return (
    <>
            <Label className="sm:col-span-6">
              Nome completo
              <Input name="nome" required minLength={3} defaultValue={cliente?.nome} autoComplete="off" />
            </Label>
            <Mascarado label="CPF ou CNPJ" name="cpfCnpj" mascara={mascaraCpfCnpj} valor={cliente?.cpfCnpj} required className="sm:col-span-3" placeholder="000.000.000-00" />
            <Label className="sm:col-span-3">
              E-mail
              <Input name="email" type="email" required defaultValue={cliente?.email} autoComplete="off" />
            </Label>
            <Label className="sm:col-span-6">
              <span>Origem do cliente{editando ? <span className="font-normal text-muted-foreground"> (opcional)</span> : null}</span>
              <NativeSelect name="origem" defaultValue={cliente?.origem ?? ""} required={!editando}>
                <option value="" disabled={!editando}>Selecione…</option>
                {origens.map((o) => <option key={o} value={o}>{o}</option>)}
              </NativeSelect>
            </Label>
            <Label className="sm:col-span-6">
              <span>Vendedor <span className="font-normal text-muted-foreground">(quem fez a venda)</span></span>
              <Input name="vendedor" defaultValue={cliente?.vendedor ?? ""} maxLength={80} list="vendedores-cadastro" autoComplete="off" placeholder="Nome do vendedor" />
              <datalist id="vendedores-cadastro">{vendedores.map((v) => <option key={v} value={v} />)}</datalist>
            </Label>
            <Mascarado label={celularObrigatorio ? "Celular (WhatsApp)" : "Celular"} name="celular" mascara={mascaraTelefone} valor={cliente?.celular} className="sm:col-span-3" placeholder="(11) 98765-4321" required={celularObrigatorio} />
            <Mascarado label="Telefone fixo (opcional)" name="telefone" mascara={mascaraTelefone} valor={cliente?.telefone} className="sm:col-span-3" placeholder="(11) 3456-7890" />

            <p className="mt-1 text-sm font-semibold sm:col-span-6">Endereço <span className="font-normal text-muted-foreground">(opcional)</span></p>
            <Mascarado label="CEP" name="cep" mascara={mascaraCep} valor={cliente?.cep} className="sm:col-span-2" placeholder="00000-000" />
            <Label className="sm:col-span-4">Rua<Input name="endereco" defaultValue={cliente?.endereco ?? ""} maxLength={150} /></Label>
            <Label className="sm:col-span-2">Número<Input name="numero" defaultValue={cliente?.numero ?? ""} maxLength={20} /></Label>
            <Label className="sm:col-span-2">Complemento<Input name="complemento" defaultValue={cliente?.complemento ?? ""} maxLength={100} /></Label>
            <Label className="sm:col-span-2">Bairro<Input name="bairro" defaultValue={cliente?.bairro ?? ""} maxLength={100} /></Label>
            <GrupoAsaas aberto={aberto} valor={cliente ? cliente.grupoAsaas : undefined} />
            <Label className="sm:col-span-6">
              Observações
              <Textarea name="observacoes" defaultValue={cliente?.observacoes ?? ""} maxLength={1000} />
            </Label>
    </>
  );
}

function Mascarado({ label, name, mascara, valor, className, ...rest }: {
  label: string;
  name: string;
  mascara: (v: string) => string;
  valor?: string | null;
  className?: string;
  required?: boolean;
  placeholder?: string;
}) {
  const [v, setV] = useState(mascara(valor ?? ""));
  return (
    <Label className={className}>
      {label}
      <Input name={name} value={v} onChange={(e) => setV(mascara(e.target.value))} inputMode="numeric" autoComplete="off" {...rest} />
    </Label>
  );
}

/** Grupo do cliente no Asaas. Cliente novo já vem com o grupo padrão (Gestão → Padrões de cobrança). */
function GrupoAsaas({ aberto, valor }: { aberto: boolean; valor: string | null | undefined }) {
  const novo = valor === undefined;
  const [v, setV] = useState(valor ?? "");
  const [padrao, setPadrao] = useState<string | null>(null);
  useEffect(() => {
    if (!aberto) return;
    api<PadroesCobranca>("/configuracoes/cobranca")
      .then((p) => {
        setPadrao(p.grupoClientePadrao);
        if (novo && p.grupoClientePadrao) setV((atual) => atual || p.grupoClientePadrao!);
      })
      .catch(() => {});
  }, [aberto, novo]);
  return (
    <Label className="sm:col-span-6">
      <span>Grupo no Asaas <span className="font-normal text-muted-foreground">(opcional)</span></span>
      <Input name="grupoAsaas" value={v} onChange={(e) => setV(e.target.value)} maxLength={100} list="grupos-asaas" placeholder="Ex.: CLIENTES MENSAISTOLOGICO CNP" autoComplete="off" />
      <datalist id="grupos-asaas">{padrao && <option value={padrao} />}</datalist>
      <span className="text-xs font-normal text-muted-foreground">
        Use exatamente o nome do grupo no Asaas; se não existir, o Asaas cria.{novo ? "" : " Em branco, mantém o grupo que já está no Asaas."}
      </span>
    </Label>
  );
}

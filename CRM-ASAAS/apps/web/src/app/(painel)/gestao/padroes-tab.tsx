"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircleIcon } from "lucide-react";
import { enviar } from "@/lib/api";
import { data } from "@/lib/format";
import type { PadroesCobranca } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

const virgula = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Gestão → Padrões de cobrança: multa, juros e desconto usados nas assinaturas criadas pelo CRM. */
export function PadroesTab({ padroes }: { padroes: PadroesCobranca }) {
  const router = useRouter();
  const [usarAsaas, setUsarAsaas] = useState(padroes.usarPadraoAsaas);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();

  return (
    <Card className="p-6">
      <form
        className="flex max-w-2xl flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          setErro(null);
          setMsg(null);
          startTransition(async () => {
            try {
              await enviar("/configuracoes/cobranca", "PUT", { ...f, usarPadraoAsaas: usarAsaas });
              setMsg("Padrões salvos. Valem para as próximas assinaturas criadas pelo CRM.");
              router.refresh();
            } catch (err) {
              setErro(err instanceof Error ? err.message : "Erro ao salvar");
            }
          });
        }}
      >
        <div>
          <h2 className="font-serif text-lg font-semibold">Padrões de cobrança</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Usados ao criar assinaturas, cobranças e clientes pelo CRM. Em cada assinatura dá para personalizar. Assinaturas que já existem não mudam.
          </p>
        </div>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-semibold">Multa e juros por atraso</legend>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="radio" name="_modo" checked={usarAsaas} onChange={() => setUsarAsaas(true)} className="mt-0.5 size-4.5 accent-primary" />
            <span>
              Usar a configuração da conta no Asaas
              <span className="block text-xs text-muted-foreground">O CRM não envia multa nem juros, e o Asaas aplica o que está configurado na sua conta.</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="radio" name="_modo" checked={!usarAsaas} onChange={() => setUsarAsaas(false)} className="mt-0.5 size-4.5 accent-primary" />
            <span>
              Definir aqui no CRM
              <span className="block text-xs text-muted-foreground">O CRM envia os valores abaixo em toda assinatura nova.</span>
            </span>
          </label>
          <div className="grid gap-3 pl-7 sm:grid-cols-2">
            <Label>Multa (%)<Input name="multa" defaultValue={virgula(padroes.multa)} inputMode="decimal" disabled={usarAsaas} /></Label>
            <Label>Juros (% ao mês)<Input name="juros" defaultValue={virgula(padroes.juros)} inputMode="decimal" disabled={usarAsaas} /></Label>
            <p className="text-xs text-muted-foreground sm:col-span-2">Limites do Código de Defesa do Consumidor: multa até 2% e juros até 1% ao mês.</p>
          </div>
          {/* campos desativados não vão no formulário: manda os valores atuais */}
          {usarAsaas && (
            <>
              <input type="hidden" name="multa" value={virgula(padroes.multa)} />
              <input type="hidden" name="juros" value={virgula(padroes.juros)} />
            </>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-semibold">Grupo dos clientes novos no Asaas</legend>
          <Label>
            Grupo padrão
            <Input name="grupoClientePadrao" defaultValue={padroes.grupoClientePadrao ?? ""} maxLength={100} placeholder="Ex.: CLIENTES MENSAISP" />
          </Label>
          <p className="text-xs text-muted-foreground">Já vem preenchido no cadastro de cliente novo (dá para trocar). Em branco, o cliente fica sem grupo.</p>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-semibold">Desconto por pagamento antecipado</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label>Desconto (%)<Input name="desconto" defaultValue={virgula(padroes.desconto)} inputMode="decimal" /></Label>
            <Label>Até quantos dias antes do vencimento<Input name="descontoDias" type="number" min={0} max={30} defaultValue={padroes.descontoDias} /></Label>
            <p className="text-xs text-muted-foreground sm:col-span-2">0% = sem desconto. 0 dias = desconto até o dia do vencimento.</p>
          </div>
        </fieldset>

        {msg && <p role="status" className="rounded-xl bg-success px-4 py-3 text-sm text-success-foreground">{msg}</p>}
        {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={salvando}>
            {salvando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
            Salvar padrões
          </Button>
          {padroes.atualizadoEm && (
            <span className="text-xs text-muted-foreground">Alterado em {data(padroes.atualizadoEm)}{padroes.usuario ? ` por ${padroes.usuario}` : ""}</span>
          )}
        </div>
      </form>
    </Card>
  );
}

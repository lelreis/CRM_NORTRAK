"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2Icon, LoaderCircleIcon, PlusIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { brl, data } from "@/lib/format";
import type { CobrancaAberta, Metodo, OpcoesAssinatura, Periodicidade } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { CamposCliente } from "../../clientes/cliente-form";
import { LinkCopiavel } from "../../clientes/assinatura-form";

const CICLO_DO_PLANO: Record<Periodicidade, string> = { MENSAL: "MONTHLY", TRIMESTRAL: "QUARTERLY", SEMESTRAL: "SEMIANNUALLY", ANUAL: "YEARLY" };
const NOME_CICLO: Record<string, string> = { MONTHLY: "mensal", QUARTERLY: "trimestral", SEMIANNUALLY: "semestral", YEARLY: "anual" };
const FORMAS: { v: Metodo; label: string }[] = [
  { v: "INDEFINIDO", label: "Cliente escolhe na fatura (Pix, boleto ou cartão)" },
  { v: "PIX", label: "Pix" },
  { v: "BOLETO", label: "Boleto" },
  { v: "CARTAO_CREDITO", label: "Cartão de crédito (cliente digita no link)" },
];
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const virgula = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Resultado = { clienteId: string; nome: string; celular: string | null; plano: string; cobranca: CobrancaAberta | null };

/**
 * Venda por telefone: o funcionário do cadastro preenche tudo aqui.
 * 1) cria o cliente (CRM + Asaas)  2) cria a assinatura no Asaas  3) mostra o link para enviar.
 */
export function NovaVenda() {
  const [chave, setChave] = useState(0); // recria o formulário em "Nova venda"
  const [opcoes, setOpcoes] = useState<OpcoesAssinatura | null>(null);
  const [planoId, setPlanoId] = useState("");
  const [valor, setValor] = useState("");
  const [metodo, setMetodo] = useState<Metodo>("INDEFINIDO");
  const [vencimento, setVencimento] = useState(hoje());
  // cliente já criado numa tentativa anterior (se a assinatura falhou, não cria de novo)
  const [clienteCriado, setClienteCriado] = useState<{ id: string; nome: string; celular: string | null } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [salvando, startTransition] = useTransition();

  useEffect(() => {
    api<OpcoesAssinatura>("/assinaturas/opcoes").then(setOpcoes).catch((e: Error) => setErro(e.message));
  }, []);

  const plano = opcoes?.planos.find((p) => p.id === planoId);
  const produtos = [...new Set((opcoes?.planos ?? []).map((p) => p.produto.nome))];

  function recomecar() {
    setChave((k) => k + 1);
    setPlanoId("");
    setValor("");
    setMetodo("INDEFINIDO");
    setVencimento(hoje());
    setClienteCriado(null);
    setErro(null);
    setResultado(null);
    window.scrollTo({ top: 0 });
  }

  if (resultado) {
    const c = resultado.cobranca;
    return (
      <Card className="mx-auto flex w-full max-w-2xl flex-col gap-5 p-6">
        <div className="flex items-start gap-3">
          <CheckCircle2Icon className="mt-0.5 size-6 shrink-0 text-success-foreground" aria-hidden="true" />
          <div>
            <h2 className="font-serif text-xl font-semibold">Venda cadastrada</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {resultado.nome} foi criado(a) no CRM e no Asaas, com a assinatura do plano <strong>{resultado.plano}</strong>.
              Assim que o pagamento for confirmado, o cliente passa para Ativo automaticamente.
            </p>
          </div>
        </div>
        {c?.linkPagamento ? (
          <div className="rounded-xl bg-background p-4 text-sm">
            <div className="font-medium">1ª cobrança: {brl(c.valor)} · vence {data(`${c.vencimento.slice(0, 10)}T12:00:00-03:00`)}</div>
            <LinkCopiavel url={c.linkPagamento} whatsapp={{ nome: resultado.nome, celular: resultado.celular, plano: resultado.plano }} />
            {!resultado.celular && <p className="mt-2 text-xs text-muted-foreground">Sem celular no cadastro: copie o link e envie por outro meio.</p>}
          </div>
        ) : (
          <p className="rounded-xl bg-info px-4 py-3 text-sm text-info-foreground">
            A cobrança ainda não apareceu. Abra a ficha do cliente em instantes e use o botão “Link” da assinatura.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button onClick={recomecar}><PlusIcon aria-hidden="true" />Nova venda</Button>
          <Button asChild variant="outline"><Link href={`/clientes?busca=${encodeURIComponent(resultado.nome)}`}>Ver o cliente</Link></Button>
        </div>
      </Card>
    );
  }

  return (
    <form
      key={chave}
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        setErro(null);
        startTransition(async () => {
          let cliente = clienteCriado;
          try {
            if (!cliente) {
              const r = await enviar<{ id: string; nome: string; celular: string | null }>("/clientes", "POST", f);
              cliente = { id: r.id, nome: r.nome, celular: r.celular };
              setClienteCriado(cliente);
            }
          } catch (err) {
            setErro(err instanceof Error ? err.message : "Erro ao cadastrar o cliente");
            return;
          }
          try {
            const a = await enviar<{ primeiraCobranca: CobrancaAberta | null }>(`/clientes/${cliente.id}/assinaturas`, "POST", {
              planoId,
              valor,
              metodo,
              ciclo: plano ? CICLO_DO_PLANO[plano.periodicidade] : "MONTHLY",
              proximoVencimento: vencimento,
            });
            setResultado({ clienteId: cliente.id, nome: cliente.nome, celular: cliente.celular, plano: plano?.nome ?? "", cobranca: a.primeiraCobranca });
            window.scrollTo({ top: 0 });
          } catch (err) {
            setErro(
              `O cliente foi cadastrado, mas a assinatura não foi criada: ${err instanceof Error ? err.message : "erro"}. ` +
                "Corrija o plano/pagamento e clique de novo em “Cadastrar venda” (o cliente não será duplicado).",
            );
          }
        });
      }}
    >
      <Card className="p-6">
        <h2 className="mb-1 font-serif text-lg font-semibold">1. Cliente</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          {clienteCriado
            ? "Cliente já cadastrado nesta venda. Alterações aqui não são salvas; edite depois pela ficha, se precisar."
            : "Dados do cliente, origem e vendedor. O cadastro vai para o Asaas; origem e vendedor ficam só no CRM."}
        </p>
        <fieldset disabled={!!clienteCriado} className="grid gap-4 sm:grid-cols-6">
          <CamposCliente cliente={null} aberto celularObrigatorio />
        </fieldset>
      </Card>

      <Card className="p-6">
        <h2 className="mb-1 font-serif text-lg font-semibold">2. Plano e pagamento</h2>
        <p className="mb-4 text-sm text-muted-foreground">Cria a assinatura no Asaas. A 1ª cobrança é gerada na hora e as próximas a cada ciclo.</p>
        <div className="grid gap-4 sm:grid-cols-6">
          <Label className="sm:col-span-4">
            Plano
            <NativeSelect
              value={planoId}
              required
              onChange={(e) => {
                setPlanoId(e.target.value);
                const p = opcoes?.planos.find((x) => x.id === e.target.value);
                if (p) setValor(virgula(p.valor));
              }}
            >
              <option value="" disabled>{opcoes ? "Selecione…" : "Carregando planos…"}</option>
              {produtos.map((prod) => (
                <optgroup key={prod} label={prod}>
                  {opcoes!.planos.filter((p) => p.produto.nome === prod).map((p) => (
                    <option key={p.id} value={p.id}>{p.nome} · {brl(p.valor)}</option>
                  ))}
                </optgroup>
              ))}
            </NativeSelect>
            {plano && <span className="text-xs font-normal text-muted-foreground">Cobrança {NOME_CICLO[CICLO_DO_PLANO[plano.periodicidade]]}.</span>}
          </Label>
          <Label className="sm:col-span-2">
            Valor (R$)
            <Input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" required />
          </Label>
          <Label className="sm:col-span-4">
            Forma de pagamento
            <NativeSelect value={metodo} onChange={(e) => setMetodo(e.target.value as Metodo)}>
              {FORMAS.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
            </NativeSelect>
          </Label>
          <Label className="sm:col-span-2">
            1º vencimento
            <Input type="date" value={vencimento} min={hoje()} onChange={(e) => setVencimento(e.target.value)} required />
          </Label>
        </div>
      </Card>

      {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="text-xs text-muted-foreground">Multa, juros e desconto seguem Gestão → Padrões de cobrança.</span>
        <Button type="submit" size="lg" disabled={salvando || !opcoes}>
          {salvando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
          Cadastrar venda e gerar link
        </Button>
      </div>
    </form>
  );
}

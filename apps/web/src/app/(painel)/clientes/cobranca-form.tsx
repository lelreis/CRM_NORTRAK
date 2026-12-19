"use client";

import { useEffect, useState, useTransition } from "react";
import { LoaderCircleIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { brl, data } from "@/lib/format";
import type { CobrancaCriada, CobrancaFicha, Encargos, Metodo, PadroesCobranca } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LinkCopiavel } from "./assinatura-form";

const FORMAS: { v: Metodo; label: string; dica: string }[] = [
  { v: "INDEFINIDO", label: "Cliente escolhe na fatura", dica: "Pix, boleto ou cartão: o cliente decide ao abrir o link." },
  { v: "PIX", label: "Pix", dica: "QR Code e copia-e-cola na fatura." },
  { v: "BOLETO", label: "Boleto", dica: "Boleto (com Pix junto) na fatura. Parcelado vira carnê." },
  { v: "CARTAO_CREDITO", label: "Cartão de crédito", dica: "O cliente digita o cartão no link do Asaas. Parcelado no cartão: até 21x (Visa/Master) ou 12x (outras)." },
];

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const virgula = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const paraNumero = (v: string) => Number(v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v);
const diaSP = (v: string) => data(`${v.slice(0, 10)}T12:00:00-03:00`);

type Props = {
  aberto: boolean;
  fechar: () => void;
  clienteId: string;
  /** cobrança para editar; ausente = nova */
  cobranca?: CobrancaFicha | null;
  /** para o botão "Enviar pelo WhatsApp" */
  contato?: { nome: string; celular: string | null };
  salvo: (msg: string) => void;
};

type Resultado = { titulo: string; itens: { linkPagamento: string | null; vencimento: string; valor: number; parcela: number | null }[] };

/** Nova cobrança avulsa / parcelada, ou edição de uma cobrança em aberto. Grava direto no Asaas. */
export function CobrancaFormDialog({ aberto, fechar, clienteId, cobranca, contato, salvo }: Props) {
  const editando = !!cobranca;
  const [padroes, setPadroes] = useState<PadroesCobranca | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);

  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [metodo, setMetodo] = useState<Metodo>("INDEFINIDO");
  const [vencimento, setVencimento] = useState(hoje());
  const [parcelas, setParcelas] = useState("1");
  const [valorDe, setValorDe] = useState<"total" | "parcela">("total");
  const [personalizar, setPersonalizar] = useState(false);
  const [enc, setEnc] = useState<Record<keyof Encargos, string>>({ multa: "2", juros: "1", desconto: "0", descontoDias: "0" });

  useEffect(() => {
    if (!aberto) return;
    setErro(null);
    setResultado(null);
    setPersonalizar(false);
    if (cobranca) {
      setDescricao(cobranca.descricao ?? "");
      setValor(virgula(cobranca.valor));
      setMetodo(cobranca.metodo);
      const v = cobranca.vencimento.slice(0, 10);
      setVencimento(v < hoje() ? hoje() : v);
    } else {
      setDescricao("");
      setValor("");
      setMetodo("INDEFINIDO");
      setVencimento(hoje());
      setParcelas("1");
      setValorDe("total");
    }
    api<PadroesCobranca>("/configuracoes/cobranca")
      .then((p) => {
        setPadroes(p);
        setEnc({ multa: virgula(p.multa), juros: virgula(p.juros), desconto: virgula(p.desconto), descontoDias: String(p.descontoDias) });
      })
      .catch((e: Error) => setErro(e.message));
  }, [aberto, cobranca]);

  const n = Math.max(1, Math.floor(Number(parcelas) || 1));
  const v = paraNumero(valor);
  const previa =
    n > 1 && v > 0
      ? valorDe === "total"
        ? `${n}x de ${brl(Math.floor((v / n) * 100) / 100)} (total ${brl(v)}; diferença de centavos vai na última)`
        : `${n}x de ${brl(v)} = total ${brl(v * n)}`
      : null;
  const resumoPadrao = !padroes
    ? ""
    : [
        padroes.usarPadraoAsaas ? "Multa e juros: os da configuração da sua conta no Asaas" : `Multa ${virgula(padroes.multa)}% · Juros ${virgula(padroes.juros)}% ao mês`,
        padroes.desconto > 0 ? `Desconto ${virgula(padroes.desconto)}% até ${padroes.descontoDias} dia(s) antes do vencimento` : "Sem desconto",
      ].join(" · ");

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const corpo = { descricao, valor, metodo, vencimento, encargos: personalizar ? enc : null };
    startTransition(async () => {
      try {
        if (editando) {
          const r = await enviar<{ cobranca: Resultado["itens"][number] }>(`/cobrancas/${cobranca!.id}`, "PUT", corpo);
          setResultado({ titulo: "Cobrança atualizada no Asaas.", itens: [r.cobranca] });
        } else {
          const r = await enviar<CobrancaCriada>(`/clientes/${clienteId}/cobrancas`, "POST", { ...corpo, parcelas: n, valorDe });
          setResultado({
            titulo: r.parcelas > 1 ? `Parcelamento criado no Asaas: ${r.parcelas}x, total ${brl(r.total)}.` : "Cobrança criada no Asaas.",
            itens: r.cobrancas,
          });
        }
      } catch (err) {
        setErro(err instanceof Error ? err.message : "Erro ao salvar");
      }
    });
  }

  function concluir() {
    const msg = resultado?.titulo ?? "";
    setResultado(null);
    salvo(msg);
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) { if (resultado) concluir(); else fechar(); } }}>
      <DialogContent className="max-w-2xl">
        {resultado ? (
          <div className="flex flex-col">
            <DialogHeader>
              <DialogTitle>{resultado.titulo}</DialogTitle>
              <DialogDescription>
                {resultado.itens.length > 1
                  ? "Cada parcela tem o próprio link. Envie ao cliente o da 1ª parcela (as próximas também ficam na ficha, em Cobranças)."
                  : "Envie o link abaixo para o cliente pagar. Ele também fica na ficha, em Cobranças → Fatura."}
              </DialogDescription>
            </DialogHeader>
            <div className="flex max-h-[55vh] flex-col gap-2 overflow-y-auto px-6 py-5">
              {resultado.itens.map((c, i) => (
                <div key={i} className="rounded-xl bg-background p-4 text-sm">
                  <div className="font-medium">
                    {c.parcela ? `Parcela ${c.parcela} · ` : ""}{brl(c.valor)} · vence {diaSP(c.vencimento)}
                  </div>
                  {c.linkPagamento && (i === 0 || resultado.itens.length <= 3) && <LinkCopiavel url={c.linkPagamento} whatsapp={contato} />}
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button onClick={concluir}>Concluir</Button>
            </DialogFooter>
          </div>
        ) : (
          <form className="flex flex-col" onSubmit={salvar}>
            <DialogHeader>
              <DialogTitle>{editando ? `Editar cobrança${cobranca?.parcela ? ` · parcela ${cobranca.parcela}` : ""}` : "Nova cobrança avulsa"}</DialogTitle>
              <DialogDescription>
                {editando
                  ? "As alterações são gravadas direto no Asaas e valem para o link que o cliente já recebeu."
                  : "Cobrança única (adesão, taxa, mensalidade solta) ou parcelada. É criada direto no Asaas."}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 px-6 py-5 sm:grid-cols-6">
              {editando && cobranca?.asaasAssinaturaId && (
                <p className="rounded-xl bg-info px-4 py-3 text-sm text-info-foreground sm:col-span-6">
                  Esta cobrança foi gerada por uma assinatura. A mudança vale só para ela; para mudar as próximas, edite a assinatura.
                </p>
              )}
              <Label className="sm:col-span-6">
                Descrição na fatura
                <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={500} required minLength={3} placeholder="Ex.: Taxa de adesão" className="min-h-14" />
              </Label>

              <Label className="sm:col-span-3">
                Forma de pagamento
                <NativeSelect value={metodo} onChange={(e) => setMetodo(e.target.value as Metodo)}>
                  {FORMAS.map((f) => <option key={f.v} value={f.v}>{f.label}</option>)}
                </NativeSelect>
                <span className="text-xs font-normal text-muted-foreground">{FORMAS.find((f) => f.v === metodo)?.dica}</span>
              </Label>
              <Label className="sm:col-span-3">
                {editando ? "Vencimento" : n > 1 ? "Vencimento da 1ª parcela" : "Vencimento"}
                <Input type="date" value={vencimento} min={hoje()} onChange={(e) => setVencimento(e.target.value)} required />
                {n > 1 && !editando && <span className="text-xs font-normal text-muted-foreground">As outras vencem no mesmo dia dos meses seguintes.</span>}
              </Label>

              {!editando && (
                <Label className="sm:col-span-2">
                  Parcelas
                  <NativeSelect value={parcelas} onChange={(e) => setParcelas(e.target.value)}>
                    <option value="1">À vista (1x)</option>
                    {Array.from({ length: metodo === "CARTAO_CREDITO" ? 20 : 23 }, (_, i) => i + 2).map((k) => (
                      <option key={k} value={k}>{k}x</option>
                    ))}
                  </NativeSelect>
                </Label>
              )}
              {!editando && n > 1 && (
                <Label className="sm:col-span-2">
                  O valor informado é
                  <NativeSelect value={valorDe} onChange={(e) => setValorDe(e.target.value as "total" | "parcela")}>
                    <option value="total">O total</option>
                    <option value="parcela">De cada parcela</option>
                  </NativeSelect>
                </Label>
              )}
              <Label className={editando || n === 1 ? "sm:col-span-3" : "sm:col-span-2"}>
                {n > 1 && !editando ? (valorDe === "total" ? "Valor total (R$)" : "Valor da parcela (R$)") : "Valor (R$)"}
                <Input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" required />
              </Label>
              {previa && !editando && <p className="-mt-2 text-sm text-muted-foreground sm:col-span-6">{previa}</p>}

              <fieldset className="rounded-xl border p-4 sm:col-span-6">
                <legend className="px-1 text-sm font-semibold">Multa, juros e desconto</legend>
                <label className="flex items-center gap-2.5 text-sm">
                  <input type="checkbox" checked={personalizar} onChange={(e) => setPersonalizar(e.target.checked)} className="size-4.5 accent-primary" />
                  Personalizar para esta cobrança
                </label>
                {!personalizar ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {editando ? "Mantém o que já está na cobrança." : `Padrão: ${resumoPadrao}.`} Altere os padrões em Gestão → Padrões de cobrança.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-4">
                    <Label>Multa (%)<Input value={enc.multa} onChange={(e) => setEnc({ ...enc, multa: e.target.value })} inputMode="decimal" /></Label>
                    <Label>Juros (% ao mês)<Input value={enc.juros} onChange={(e) => setEnc({ ...enc, juros: e.target.value })} inputMode="decimal" /></Label>
                    <Label>Desconto (%)<Input value={enc.desconto} onChange={(e) => setEnc({ ...enc, desconto: e.target.value })} inputMode="decimal" /></Label>
                    <Label>Dias antes<Input type="number" min={0} max={30} value={enc.descontoDias} onChange={(e) => setEnc({ ...enc, descontoDias: e.target.value })} /></Label>
                    <p className="text-xs text-muted-foreground sm:col-span-4">Limites legais: multa até 2% e juros até 1% ao mês.</p>
                  </div>
                )}
              </fieldset>

              {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive sm:col-span-6">{erro}</p>}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
              <Button type="submit" disabled={salvando}>
                {salvando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
                {editando ? "Salvar no Asaas" : n > 1 ? `Criar ${n} parcelas` : "Criar cobrança"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

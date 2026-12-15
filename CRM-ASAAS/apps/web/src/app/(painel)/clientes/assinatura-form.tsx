"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { CheckIcon, CopyIcon, ExternalLinkIcon, LoaderCircleIcon, MessageCircleIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { brl, data } from "@/lib/format";
import type { AssinaturaResumo, CobrancaAberta, Encargos, Metodo, OpcoesAssinatura, Periodicidade } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const CICLOS: { v: string; label: string }[] = [
  { v: "MONTHLY", label: "Mensal" },
  { v: "BIMONTHLY", label: "Bimestral" },
  { v: "QUARTERLY", label: "Trimestral" },
  { v: "SEMIANNUALLY", label: "Semestral" },
  { v: "YEARLY", label: "Anual" },
];
const CICLO_DO_PLANO: Record<Periodicidade, string> = { MENSAL: "MONTHLY", TRIMESTRAL: "QUARTERLY", SEMESTRAL: "SEMIANNUALLY", ANUAL: "YEARLY" };

const FORMAS: { v: Metodo; label: string; dica: string }[] = [
  { v: "INDEFINIDO", label: "Cliente escolhe na fatura", dica: "Pix, boleto ou cartão: o cliente decide ao abrir o link." },
  { v: "PIX", label: "Pix", dica: "QR Code e copia-e-cola na fatura." },
  { v: "BOLETO", label: "Boleto", dica: "Boleto (com Pix junto) na fatura." },
  { v: "CARTAO_CREDITO", label: "Cartão de crédito", dica: "O cliente digita o cartão no link do Asaas. Depois, as próximas mensalidades são cobradas sozinhas no cartão." },
];

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dataInput = (v: string | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : "");
const virgula = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Props = {
  aberto: boolean;
  fechar: () => void;
  clienteId: string;
  /** assinatura para editar; ausente = nova */
  assinatura?: AssinaturaResumo | null;
  /** já tem outra assinatura ativa (mostra aviso) */
  temAtiva?: boolean;
  /** para o botão "Enviar pelo WhatsApp" */
  contato?: { nome: string; celular: string | null };
  salvo: (msg: string) => void;
};

/** Nova assinatura / editar assinatura. Grava direto no Asaas (feito pela API) e depois no CRM. */
export function AssinaturaFormDialog({ aberto, fechar, clienteId, assinatura, temAtiva, contato, salvo }: Props) {
  const editando = !!assinatura;
  const [opcoes, setOpcoes] = useState<OpcoesAssinatura | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();
  const [resultado, setResultado] = useState<{ msg: string; cobranca: CobrancaAberta | null } | null>(null);

  // campos controlados
  const [planoId, setPlanoId] = useState("");
  const [valor, setValor] = useState("");
  const [ciclo, setCiclo] = useState("MONTHLY");
  const [metodo, setMetodo] = useState<Metodo>("INDEFINIDO");
  const [vencimento, setVencimento] = useState(hoje());
  const [descricao, setDescricao] = useState("");
  const [termino, setTermino] = useState<"nunca" | "data" | "qtd">("nunca");
  const [fimEm, setFimEm] = useState("");
  const [maxCobrancas, setMaxCobrancas] = useState("12");
  const [personalizar, setPersonalizar] = useState(false);
  const [enc, setEnc] = useState<Record<keyof Encargos, string>>({ multa: "2", juros: "1", desconto: "0", descontoDias: "0" });
  const [aplicarPendentes, setAplicarPendentes] = useState(true);

  useEffect(() => {
    if (!aberto) return;
    setErro(null);
    setResultado(null);
    api<OpcoesAssinatura>("/assinaturas/opcoes")
      .then((o) => {
        setOpcoes(o);
        const p = o.padroes;
        setEnc({ multa: virgula(p.multa), juros: virgula(p.juros), desconto: virgula(p.desconto), descontoDias: String(p.descontoDias) });
        setPersonalizar(false);
        if (assinatura) {
          setPlanoId(assinatura.planoId ?? "");
          setValor(virgula(assinatura.valor));
          setCiclo(assinatura.ciclo);
          setMetodo(assinatura.metodo);
          setVencimento(dataInput(assinatura.proximoVencimento) || hoje());
          const plano = o.planos.find((x) => x.id === assinatura.planoId);
          setDescricao(assinatura.descricao && assinatura.descricao !== plano?.nome ? assinatura.descricao : "");
          setTermino(assinatura.fimEm ? "data" : "nunca");
          setFimEm(dataInput(assinatura.fimEm));
          setAplicarPendentes(true);
        } else {
          setPlanoId("");
          setValor("");
          setCiclo("MONTHLY");
          setMetodo("INDEFINIDO");
          setVencimento(hoje());
          setDescricao("");
          setTermino("nunca");
          setFimEm("");
        }
      })
      .catch((e: Error) => setErro(e.message));
  }, [aberto, assinatura]);

  const plano = opcoes?.planos.find((p) => p.id === planoId);
  const produtos = useMemo(() => {
    const m = new Map<string, OpcoesAssinatura["planos"]>();
    for (const p of opcoes?.planos ?? []) m.set(p.produto.nome, [...(m.get(p.produto.nome) ?? []), p]);
    return [...m.entries()];
  }, [opcoes]);
  const padroes = opcoes?.padroes;
  const resumoPadrao = !padroes
    ? ""
    : [
        padroes.usarPadraoAsaas ? "Multa e juros: os da configuração da sua conta no Asaas" : `Multa ${virgula(padroes.multa)}% · Juros ${virgula(padroes.juros)}% ao mês`,
        padroes.desconto > 0 ? `Desconto ${virgula(padroes.desconto)}% até ${padroes.descontoDias} dia(s) antes do vencimento` : "Sem desconto",
      ].join(" · ");

  function escolherPlano(id: string) {
    setPlanoId(id);
    const p = opcoes?.planos.find((x) => x.id === id);
    if (p && !editando) {
      setValor(virgula(p.valor));
      setCiclo(CICLO_DO_PLANO[p.periodicidade]);
    }
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const corpo = {
      planoId,
      valor,
      metodo,
      ciclo,
      proximoVencimento: vencimento,
      descricao: descricao.trim() || null,
      fimEm: termino === "data" ? fimEm : null,
      ...(editando ? { aplicarPendentes } : { maxCobrancas: termino === "qtd" ? maxCobrancas : null }),
      encargos: personalizar ? enc : null,
    };
    startTransition(async () => {
      try {
        if (editando) {
          const r = await enviar<{ proximaCobranca: CobrancaAberta | null }>(`/assinaturas/${assinatura!.id}`, "PUT", corpo);
          setResultado({ msg: "Assinatura atualizada no Asaas e no CRM.", cobranca: r.proximaCobranca });
        } else {
          const r = await enviar<{ primeiraCobranca: CobrancaAberta | null }>(`/clientes/${clienteId}/assinaturas`, "POST", corpo);
          setResultado({ msg: "Assinatura criada no Asaas.", cobranca: r.primeiraCobranca });
        }
      } catch (err) {
        setErro(err instanceof Error ? err.message : "Erro ao salvar");
      }
    });
  }

  function concluir() {
    const msg = resultado?.msg ?? "";
    setResultado(null);
    salvo(msg);
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) { if (resultado) concluir(); else fechar(); } }}>
      <DialogContent className="max-w-2xl">
        {resultado ? (
          <Resultado resultado={resultado} concluir={concluir} whatsapp={contato ? { ...contato, plano: opcoes?.planos.find((p) => p.id === planoId)?.nome } : undefined} />
        ) : (
          <form className="flex flex-col" onSubmit={salvar}>
            <DialogHeader>
              <DialogTitle>{editando ? "Editar assinatura" : "Nova assinatura"}</DialogTitle>
              <DialogDescription>
                {editando
                  ? "As alterações são gravadas direto no Asaas."
                  : "A assinatura é criada no Asaas, que gera a 1ª cobrança na hora e as próximas a cada ciclo."}
              </DialogDescription>
            </DialogHeader>

            {!opcoes && !erro ? (
              <p className="px-6 py-10 text-center text-sm text-muted-foreground">Carregando planos…</p>
            ) : (
              <div className="grid gap-4 px-6 py-5 sm:grid-cols-6">
                {temAtiva && !editando && (
                  <p className="rounded-xl bg-warning px-4 py-3 text-sm text-warning-foreground sm:col-span-6">
                    Este cliente já tem uma assinatura ativa. Uma nova assinatura gera cobranças separadas.
                  </p>
                )}
                <Label className="sm:col-span-4">
                  Plano
                  <NativeSelect value={planoId} onChange={(e) => escolherPlano(e.target.value)} required>
                    <option value="" disabled>Selecione…</option>
                    {produtos.map(([produto, planos]) => (
                      <optgroup key={produto} label={produto}>
                        {planos.map((p) => <option key={p.id} value={p.id}>{p.nome} · {brl(p.valor)}</option>)}
                      </optgroup>
                    ))}
                  </NativeSelect>
                </Label>
                <Label className="sm:col-span-2">
                  Valor (R$)
                  <Input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="59,90" required />
                </Label>

                <Label className="sm:col-span-3">
                  Forma de pagamento
                  <NativeSelect value={metodo} onChange={(e) => setMetodo(e.target.value as Metodo)}>
                    {FORMAS.map((f) => <option key={f.v} value={f.v}>{f.label}</option>)}
                  </NativeSelect>
                  <span className="text-xs font-normal text-muted-foreground">{FORMAS.find((f) => f.v === metodo)?.dica}</span>
                </Label>
                <Label className="sm:col-span-3">
                  Ciclo
                  <NativeSelect value={ciclo} onChange={(e) => setCiclo(e.target.value)}>
                    {CICLOS.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
                    {!CICLOS.some((c) => c.v === ciclo) && <option value={ciclo}>{ciclo}</option>}
                  </NativeSelect>
                </Label>

                <Label className="sm:col-span-3">
                  {editando ? "Próximo vencimento" : "1º vencimento"}
                  <Input type="date" value={vencimento} min={hoje()} onChange={(e) => setVencimento(e.target.value)} required />
                </Label>
                <Label className="sm:col-span-3">
                  Término
                  <NativeSelect value={termino} onChange={(e) => setTermino(e.target.value as typeof termino)}>
                    <option value="nunca">Sem término (até cancelar)</option>
                    <option value="data">Até uma data</option>
                    {!editando && <option value="qtd">Número de cobranças</option>}
                  </NativeSelect>
                </Label>
                {termino === "data" && (
                  <Label className="sm:col-span-3 sm:col-start-4">
                    Última cobrança até
                    <Input type="date" value={fimEm} min={vencimento} onChange={(e) => setFimEm(e.target.value)} required />
                  </Label>
                )}
                {termino === "qtd" && (
                  <Label className="sm:col-span-3 sm:col-start-4">
                    Quantidade de cobranças
                    <Input type="number" min={1} max={120} value={maxCobrancas} onChange={(e) => setMaxCobrancas(e.target.value)} required />
                  </Label>
                )}

                <Label className="sm:col-span-6">
                  <span>Descrição na fatura <span className="font-normal text-muted-foreground">(opcional)</span></span>
                  <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={500} placeholder={plano?.nome ?? "Nome do plano"} className="min-h-14" />
                  <span className="text-xs font-normal text-muted-foreground">
                    Em branco, usa o nome do plano. A descrição é o que liga a assinatura ao plano em Gestão → Planos do Asaas.
                  </span>
                </Label>

                <fieldset className="rounded-xl border p-4 sm:col-span-6">
                  <legend className="px-1 text-sm font-semibold">Multa, juros e desconto</legend>
                  <label className="flex items-center gap-2.5 text-sm">
                    <input type="checkbox" checked={personalizar} onChange={(e) => setPersonalizar(e.target.checked)} className="size-4.5 accent-primary" />
                    Personalizar para esta assinatura
                  </label>
                  {!personalizar ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {editando ? "Mantém o que já está na assinatura." : `Padrão: ${resumoPadrao}.`} Altere os padrões em Gestão → Padrões de cobrança.
                    </p>
                  ) : (
                    <div className="mt-3 grid gap-3 sm:grid-cols-4">
                      <Label>Multa (%)<Input value={enc.multa} onChange={(e) => setEnc({ ...enc, multa: e.target.value })} inputMode="decimal" /></Label>
                      <Label>Juros (% ao mês)<Input value={enc.juros} onChange={(e) => setEnc({ ...enc, juros: e.target.value })} inputMode="decimal" /></Label>
                      <Label>Desconto (%)<Input value={enc.desconto} onChange={(e) => setEnc({ ...enc, desconto: e.target.value })} inputMode="decimal" /></Label>
                      <Label>Dias antes<Input type="number" min={0} max={30} value={enc.descontoDias} onChange={(e) => setEnc({ ...enc, descontoDias: e.target.value })} /></Label>
                      <p className="text-xs text-muted-foreground sm:col-span-4">Limites legais: multa até 2% e juros até 1% ao mês. Desconto vale para pagamento até X dias antes do vencimento (0 = até o dia).</p>
                    </div>
                  )}
                </fieldset>

                {editando && (
                  <label className="flex items-start gap-2.5 text-sm sm:col-span-6">
                    <input type="checkbox" checked={aplicarPendentes} onChange={(e) => setAplicarPendentes(e.target.checked)} className="mt-0.5 size-4.5 accent-primary" />
                    <span>
                      Aplicar também às cobranças já geradas e ainda não pagas
                      <span className="block text-xs text-muted-foreground">Desmarcado, a mudança vale só para as próximas cobranças.</span>
                    </span>
                  </label>
                )}

                {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive sm:col-span-6">{erro}</p>}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
              <Button type="submit" disabled={salvando || !opcoes}>
                {salvando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
                {editando ? "Salvar no Asaas" : "Criar assinatura"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Resultado({ resultado, concluir, whatsapp }: {
  resultado: { msg: string; cobranca: CobrancaAberta | null };
  concluir: () => void;
  whatsapp?: { nome: string; celular: string | null; plano?: string | null };
}) {
  const c = resultado.cobranca;
  return (
    <div className="flex flex-col">
      <DialogHeader>
        <DialogTitle>{resultado.msg}</DialogTitle>
        <DialogDescription>
          {c ? "Envie o link abaixo para o cliente pagar. Ele também fica no botão \"Link\" da assinatura." : "A cobrança ainda não apareceu. Use o botão \"Link\" da assinatura em instantes."}
        </DialogDescription>
      </DialogHeader>
      {c && (
        <div className="px-6 py-5">
          <div className="rounded-xl bg-background p-4 text-sm">
            <div className="font-medium">{brl(c.valor)} · vence {data(`${c.vencimento.slice(0, 10)}T12:00:00-03:00`)}</div>
            {c.linkPagamento ? <LinkCopiavel url={c.linkPagamento} whatsapp={whatsapp} /> : <p className="mt-1 text-muted-foreground">Sem link de fatura.</p>}
          </div>
        </div>
      )}
      <DialogFooter>
        <Button onClick={concluir}>Concluir</Button>
      </DialogFooter>
    </div>
  );
}

/** Link do WhatsApp com a mensagem pronta (celular com DDD; sem celular, sem botão). */
export function linkWhatsApp(celular: string | null | undefined, mensagem: string) {
  const dig = (celular ?? "").replace(/\D/g, "");
  if (dig.length < 10) return null;
  return `https://wa.me/${dig.length <= 11 ? `55${dig}` : dig}?text=${encodeURIComponent(mensagem)}`;
}

/** Mensagem padrão para enviar o link de pagamento. */
export const mensagemPagamento = (nome: string, url: string, plano?: string | null) =>
  `Olá, ${nome.split(" ")[0]}! Tudo bem? Segue o link para pagamento${plano ? ` do seu plano ${plano}` : ""}: ${url}\n\nQualquer dúvida, é só responder esta mensagem.`;

/** Link da fatura com botões copiar/abrir e, se houver celular, enviar pelo WhatsApp. */
export function LinkCopiavel({ url, whatsapp }: { url: string; whatsapp?: { celular: string | null; nome: string; plano?: string | null } }) {
  const [copiado, setCopiado] = useState(false);
  const wa = whatsapp ? linkWhatsApp(whatsapp.celular, mensagemPagamento(whatsapp.nome, url, whatsapp.plano)) : null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg border bg-card px-3 py-2 text-xs">{url}</code>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => navigator.clipboard?.writeText(url).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 2000); })}
      >
        {copiado ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
        {copiado ? "Copiado" : "Copiar"}
      </Button>
      <Button asChild size="sm" variant="outline">
        <a href={url} target="_blank" rel="noreferrer"><ExternalLinkIcon aria-hidden="true" />Abrir</a>
      </Button>
      {wa && (
        <Button asChild size="sm">
          <a href={wa} target="_blank" rel="noreferrer"><MessageCircleIcon aria-hidden="true" />Enviar pelo WhatsApp</a>
        </Button>
      )}
    </div>
  );
}

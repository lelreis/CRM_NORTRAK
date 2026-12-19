"use client";

import { useEffect, useState, useTransition } from "react";
import { LoaderCircleIcon, TriangleAlertIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { useEmpresa } from "@/components/empresa-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label, NativeSelect, Textarea } from "@/components/ui/input";

type Previa = { assinaturas: number; cobrancasAvulsas: number };
type Resultado = { assinaturas: number; cobrancas: number; avisoAsaas: string | null };

/** Cancelar o plano: o cliente fica no CRM e no Asaas, sem cobranças. Volta com uma nova assinatura. */
export function CancelarClienteDialog({ cliente, fechar, salvo }: {
  cliente: { id: string; nome: string } | null;
  fechar: () => void;
  salvo: (msg: string) => void;
}) {
  const { motivosCancelamento } = useEmpresa();
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [motivo, setMotivo] = useState("");
  const [detalhe, setDetalhe] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();

  useEffect(() => {
    if (!cliente) return;
    setPrevia(null); setMotivo(""); setDetalhe(""); setErro(null);
    api<Previa>(`/clientes/${cliente.id}/cancelamento`).then(setPrevia).catch((e: Error) => setErro(e.message));
  }, [cliente]);

  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

  return (
    <Dialog open={cliente !== null} onOpenChange={(o) => !o && fechar()}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!cliente) return;
            setErro(null);
            startTransition(async () => {
              try {
                const r = await enviar<Resultado>(`/clientes/${cliente.id}/cancelar`, "POST", { motivo, detalhe });
                const partes = [
                  r.assinaturas && plural(r.assinaturas, "assinatura cancelada", "assinaturas canceladas"),
                  r.cobrancas && plural(r.cobrancas, "cobrança avulsa cancelada", "cobranças avulsas canceladas"),
                ].filter(Boolean);
                salvo(`Plano cancelado${partes.length ? ` (${partes.join(", ")})` : ""}. O cliente continua no Asaas, sem cobranças.${r.avisoAsaas ? ` ${r.avisoAsaas}` : ""}`);
              } catch (err) {
                setErro(err instanceof Error ? err.message : "Erro ao cancelar");
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Cancelar o plano de {cliente?.nome}?</DialogTitle>
            <DialogDescription>O cliente continua no CRM e no Asaas, com o histórico. Para voltar, é só “Reativar”.</DialogDescription>
          </DialogHeader>
          <div className="mx-6 mt-5 flex gap-3 rounded-xl border border-[#F4DDB3] bg-[#FFF8EC] p-4 text-sm">
            <TriangleAlertIcon className="mt-0.5 size-4.5 shrink-0 text-warning-foreground" aria-hidden="true" />
            <ul className="flex list-disc flex-col gap-1 pl-4">
              <li>
                {previa ? (
                  <>Cancela no Asaas <strong>{plural(previa.assinaturas, "assinatura", "assinaturas")}</strong> (com as cobranças em aberto delas)
                  {previa.cobrancasAvulsas > 0 && <> e <strong>{plural(previa.cobrancasAvulsas, "cobrança avulsa/parcela", "cobranças avulsas/parcelas")}</strong> em aberto</>}.</>
                ) : "Calculando o que será cancelado…"}
              </li>
              <li>Cobranças já pagas não são afetadas.</li>
              <li>O motivo fica no cadastro, nas observações do cliente no Asaas e na auditoria.</li>
            </ul>
          </div>
          <div className="mx-6 mt-5 flex flex-col gap-4">
            <Label>
              Motivo do cancelamento
              <NativeSelect value={motivo} onChange={(e) => setMotivo(e.target.value)} required>
                <option value="" disabled>Selecione…</option>
                {motivosCancelamento.map((m) => <option key={m} value={m}>{m}</option>)}
              </NativeSelect>
            </Label>
            <Label>
              <span>Detalhes {motivo !== "Outro" && <span className="font-normal text-muted-foreground">(opcional)</span>}</span>
              <Textarea value={detalhe} onChange={(e) => setDetalhe(e.target.value)} maxLength={500} rows={3} required={motivo === "Outro"} placeholder="Ex.: pediu o cancelamento por telefone no dia 15/12" />
            </Label>
            {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}
          </div>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={fechar}>Voltar</Button>
            <Button type="submit" variant="destructive" disabled={salvando || !previa}>
              {salvando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
              Cancelar plano
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

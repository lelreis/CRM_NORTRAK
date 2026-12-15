import type { Metadata } from "next";
import { ShieldAlertIcon } from "lucide-react";
import { apiServer as api, usuarioLogado } from "@/lib/api-server";
import type { Faturamento } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { ErroApi, ExportarExcel, FiltroPill, PageHeader, carregar } from "@/components/shared";
import { AtualizarFaturamento, FaturamentoTabs } from "./faturamento-tabs";

export const metadata: Metadata = { title: "Faturamento" };
export const dynamic = "force-dynamic";

const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

/** Atalhos de período, calculados no horário de Brasília. */
function atalhos() {
  const hoje = ymd(new Date());
  const [a, m] = hoje.split("-").map(Number) as [number, number];
  const dia1 = (ano: number, mes: number) => {
    const d = new Date(Date.UTC(ano, mes - 1, 1));
    return d.toISOString().slice(0, 10);
  };
  const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  return [
    { id: "mes", nome: "Este mês", de: dia1(a, m), ate: hoje },
    { id: "anterior", nome: "Mês passado", de: dia1(a, m - 1), ate: ultimoDia(a, m - 1) },
    { id: "3m", nome: "Últimos 3 meses", de: dia1(a, m - 2), ate: hoje },
    { id: "ano", nome: "Este ano", de: `${a}-01-01`, ate: hoje },
    { id: "12m", nome: "Últimos 12 meses", de: dia1(a, m - 11), ate: hoje },
  ];
}

export default async function FaturamentoPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const eu = await usuarioLogado();
  if (eu.perfil !== "ADMIN") {
    return (
      <>
        <PageHeader titulo="Faturamento" />
        <div className="flex items-start gap-3 rounded-2xl border bg-card p-5">
          <ShieldAlertIcon className="mt-0.5 size-5 text-muted-foreground" aria-hidden="true" />
          <div>
            <div className="font-semibold">Acesso restrito</div>
            <p className="mt-1 text-sm text-muted-foreground">Apenas administradores veem o faturamento da empresa.</p>
          </div>
        </div>
      </>
    );
  }

  const sp = await searchParams;
  const valida = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const lista = atalhos();
  const de = valida(sp.de) ?? lista[0]!.de;
  const ate = valida(sp.ate) ?? lista[0]!.ate;
  const [f, erro] = await carregar(() => api<Faturamento>(`/faturamento?de=${de}&ate=${ate}`));

  return (
    <>
      <PageHeader titulo="Faturamento" descricao="Recebimentos, taxas do Asaas e despesas da empresa. Só administradores.">
        {f && <AtualizarFaturamento importacao={f.importacao} />}
        <ExportarExcel href={`/api/exportar/faturamento?de=${de}&ate=${ate}`} />
      </PageHeader>

      <div className="flex flex-wrap items-end gap-2">
        {lista.map((p) => (
          <FiltroPill key={p.id} href={`/faturamento?de=${p.de}&ate=${p.ate}`} ativo={p.de === de && p.ate === ate}>
            {p.nome}
          </FiltroPill>
        ))}
        <form action="/faturamento" className="ml-auto flex flex-wrap items-end gap-2">
          <Label className="text-xs">De<Input type="date" name="de" defaultValue={de} className="h-9 w-40" /></Label>
          <Label className="text-xs">Até<Input type="date" name="ate" defaultValue={ate} className="h-9 w-40" /></Label>
          <Button type="submit" variant="outline" size="sm">Aplicar</Button>
        </form>
      </div>

      {erro || !f ? <ErroApi mensagem={erro ?? ""} /> : <FaturamentoTabs f={f} />}
    </>
  );
}

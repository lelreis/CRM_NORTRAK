"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { brl, mesCurto } from "@/lib/format";
import { SERIES } from "@/lib/faturamento";

const eixo = { fontSize: 12, fill: "var(--muted-foreground)" };
/** Eixo em R$ curto: "1,2 mil", "600", "−600" (o "R$" fica no título e na dica). */
const compacto = (v: number) =>
  Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : Math.round(v).toLocaleString("pt-BR");

type Mes = { mes: string; bruto: number; taxas: number; despesas: number; liquido: number; resultado: number };

const SERIES_FLUXO = [
  { chave: "bruto", nome: "Recebido bruto", cor: SERIES[0] },
  { chave: "taxas", nome: "Taxas Asaas", cor: SERIES[1] },
  { chave: "despesas", nome: "Despesas", cor: SERIES[2] },
] as const;

/** Legenda em HTML (texto na cor do texto; a cor fica só na marca). */
export function Legenda({ itens }: { itens: readonly { nome: string; cor: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legenda">
      {itens.map((i) => (
        <li key={i.nome} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: i.cor }} aria-hidden="true" />
          {i.nome}
        </li>
      ))}
    </ul>
  );
}

function DicaFluxo({ active, payload, label }: { active?: boolean; payload?: { payload: Mes }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  const m = payload[0]!.payload;
  return (
    <div className="rounded-lg border bg-card px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-semibold capitalize">{mesCurto(String(label))}</div>
      {SERIES_FLUXO.map((s) => (
        <div key={s.chave} className="flex items-center gap-2">
          <span className="size-2 rounded-[2px]" style={{ background: s.cor }} aria-hidden="true" />
          <span className="flex-1 text-muted-foreground">{s.nome}</span>
          <span className="tabular-nums">{brl(m[s.chave])}</span>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t pt-1 font-semibold">
        <span>Resultado</span>
        <span className="tabular-nums">{brl(m.resultado)}</span>
      </div>
    </div>
  );
}

/** Barras agrupadas por mês: recebido bruto, taxas e despesas (mesmo eixo, em R$). */
export function FluxoMensalChart({ dados }: { dados: Mes[] }) {
  return (
    <div className="flex flex-col gap-3">
      <Legenda itens={SERIES_FLUXO} />
      <div className="h-64 w-full" role="img" aria-label="Recebido bruto, taxas do Asaas e despesas por mês, últimos 12 meses">
        <ResponsiveContainer>
          <BarChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--chart-grade)" />
            <XAxis dataKey="mes" tickFormatter={mesCurto} tick={eixo} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={compacto} tick={eixo} axisLine={false} tickLine={false} width={56} />
            <Tooltip content={<DicaFluxo />} cursor={{ fill: "rgba(127,108,246,.06)" }} />
            {SERIES_FLUXO.map((s) => (
              <Bar key={s.chave} dataKey={s.chave} name={s.nome} fill={s.cor} radius={[4, 4, 0, 0]} maxBarSize={18} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Linha do resultado mensal (líquido − despesas), com a linha do zero. */
export function ResultadoChart({ dados }: { dados: Mes[] }) {
  return (
    <div className="h-56 w-full" role="img" aria-label="Resultado mensal (recebido líquido menos despesas), últimos 12 meses">
      <ResponsiveContainer>
        <LineChart data={dados} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grade)" />
          <XAxis dataKey="mes" tickFormatter={mesCurto} tick={eixo} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tickFormatter={compacto} tick={eixo} axisLine={false} tickLine={false} width={56} />
          <ReferenceLine y={0} stroke="var(--input)" />
          <Tooltip
            formatter={(v) => [brl(Number(v)), "Resultado"]}
            labelFormatter={(l) => mesCurto(String(l))}
            contentStyle={{ borderRadius: 8, fontSize: 12 }}
          />
          <Line type="monotone" dataKey="resultado" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "#fff", fill: SERIES[0] }} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Lista com barras horizontais (magnitude, uma cor). Valor e % ao lado — nunca só a cor. */
export function BarrasLista({ itens, vazio }: { itens: { nome: string; valor: number; detalhe?: string }[]; vazio: string }) {
  const total = itens.reduce((t, i) => t + i.valor, 0);
  const max = Math.max(...itens.map((i) => i.valor), 0);
  if (!itens.length || total === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{vazio}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {itens.map((i) => (
        <li key={i.nome} title={`${i.nome}: ${brl(i.valor)} (${Math.round((i.valor / total) * 100)}%)`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{i.nome}{i.detalhe ? <span className="ml-1.5 text-xs text-muted-foreground">{i.detalhe}</span> : null}</span>
            <span className="shrink-0 tabular-nums">
              {brl(i.valor)} <span className="text-xs text-muted-foreground">{Math.round((i.valor / total) * 100)}%</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full" style={{ width: `${max ? Math.max((i.valor / max) * 100, 2) : 0}%`, background: SERIES[0] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

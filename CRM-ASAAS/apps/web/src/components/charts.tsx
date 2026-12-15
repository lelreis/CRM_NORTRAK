"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { brl, mesCurto } from "@/lib/format";

const eixo = { fontSize: 12, fill: "var(--muted-foreground)" };

export function FaturamentoChart({ dados }: { dados: { mes: string; valor: number }[] }) {
  return (
    <div className="h-60 w-full" role="img" aria-label="Faturamento mensal dos últimos 12 meses">
      <ResponsiveContainer>
        <AreaChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="fat" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand-lilas)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="var(--brand-lilas)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grade)" />
          <XAxis dataKey="mes" tickFormatter={mesCurto} tick={eixo} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={(v: number) => `R$ ${v}`} tick={eixo} axisLine={false} tickLine={false} width={64} />
          <Tooltip formatter={(v) => [brl(Number(v)), "Faturamento"]} labelFormatter={(l) => mesCurto(String(l))} />
          <Area type="monotone" dataKey="valor" stroke="var(--chart-1)" strokeWidth={2.5} fill="url(#fat)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NovosClientesChart({ dados }: { dados: { mes: string; novos: number; cancelamentos: number }[] }) {
  return (
    <div className="h-60 w-full" role="img" aria-label="Novos clientes e cancelamentos por mês">
      <ResponsiveContainer>
        <BarChart data={dados.slice(-6)} margin={{ top: 8, right: 0, left: -24, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grade)" />
          <XAxis dataKey="mes" tickFormatter={mesCurto} tick={eixo} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={eixo} axisLine={false} tickLine={false} />
          <Tooltip labelFormatter={(l) => mesCurto(String(l))} />
          <Bar dataKey="novos" name="Novos clientes" fill="var(--chart-2)" radius={[6, 6, 0, 0]} maxBarSize={28} />
          <Bar dataKey="cancelamentos" name="Cancelamentos" fill="#E08A3C" radius={[6, 6, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Sparkline({ dados }: { dados: { mes: string; valor: number }[] }) {
  return (
    <div className="h-16 w-full" aria-hidden="true">
      <ResponsiveContainer>
        <AreaChart data={dados} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <Area type="monotone" dataKey="valor" stroke="var(--brand-suave)" strokeWidth={2.5} fill="var(--brand-lilas)" fillOpacity={0.35} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

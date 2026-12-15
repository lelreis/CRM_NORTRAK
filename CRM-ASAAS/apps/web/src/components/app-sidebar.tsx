"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  ChartColumnIcon,
  ShoppingCartIcon,
  KeyRoundIcon,
  LogOutIcon,
  HouseIcon,
  SlidersHorizontalIcon,
  UsersIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { enviar } from "@/lib/api";
import { iniciais } from "@/lib/format";
import type { UsuarioLogado } from "@/lib/types";
import { useEmpresa } from "@/components/empresa-context";

const grupos: { titulo: string; somenteAdmin?: boolean; itens: { href: string; label: string; icon: LucideIcon; somenteAdmin?: boolean }[] }[] = [
  {
    titulo: "Operação",
    itens: [
      { href: "/", label: "Início", icon: HouseIcon },
      { href: "/vendas/nova", label: "Nova venda", icon: ShoppingCartIcon },
      { href: "/clientes", label: "Clientes", icon: UsersIcon },
    ],
  },
  {
    titulo: "Financeiro",
    itens: [
      { href: "/financeiro", label: "Cobranças", icon: WalletIcon },
      { href: "/faturamento", label: "Faturamento", icon: ChartColumnIcon, somenteAdmin: true },
    ],
  },
  {
    titulo: "Administração",
    somenteAdmin: true,
    itens: [{ href: "/gestao", label: "Gestão", icon: SlidersHorizontalIcon }],
  },
];

/** Logo da empresa (empresa/logo.svg|png) ou, sem arquivo, a inicial + o nome curto. Feita para fundo escuro. */
export function LogoEmpresa({ className }: { className?: string }) {
  const e = useEmpresa();
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      {e.temLogo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/marca/logo" alt={e.nome} className="h-8 w-auto max-w-48 object-contain" />
      ) : (
        <>
          <span className="grid size-8 place-items-center rounded-lg bg-brand-lilas font-serif text-lg font-semibold text-white" aria-hidden="true">
            {e.nomeCurto.trim()[0]?.toUpperCase()}
          </span>
          <span className="font-serif text-xl font-semibold leading-none text-white">{e.nomeCurto}</span>
        </>
      )}
    </div>
  );
}

export function AppSidebar({ usuario }: { usuario: UsuarioLogado }) {
  const pathname = usePathname();
  const ativo = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const [saindo, setSaindo] = useState(false);

  async function sair() {
    setSaindo(true);
    await enviar("/auth/logout", "POST").catch(() => {});
    window.location.href = "/login";
  }

  return (
    <aside className="flex w-full flex-col gap-7 bg-sidebar px-4 py-6 text-sidebar-foreground md:sticky md:top-0 md:h-screen md:w-62 md:shrink-0">
      <LogoEmpresa className="px-2" />
      <nav aria-label="Menu principal" className="flex flex-col gap-5">
        {grupos.filter((g) => !g.somenteAdmin || usuario.perfil === "ADMIN").map((g) => (
          <div key={g.titulo}>
            <p className="mb-1.5 px-3 text-[11px] uppercase tracking-[0.08em] text-sidebar-muted">{g.titulo}</p>
            {g.itens.filter((i) => !i.somenteAdmin || usuario.perfil === "ADMIN").map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={ativo(href) ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center gap-3 rounded-[10px] px-3 text-sm transition-colors hover:bg-white/6 hover:text-white",
                  ativo(href) && "bg-sidebar-accent text-sidebar-accent-foreground",
                )}
              >
                <Icon className="size-4.5" aria-hidden="true" />
                {label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="mt-auto rounded-xl bg-white/6 p-3">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-lilas text-xs font-semibold text-white">{iniciais(usuario.nome)}</span>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-white">{usuario.nome}</div>
            <div className="text-xs text-sidebar-foreground">{usuario.perfil === "ADMIN" ? "Administrador" : "Operador"}</div>
          </div>
        </div>
        <div className="mt-3 flex gap-1 border-t border-sidebar-border pt-2">
          <Link href="/trocar-senha" className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-xs hover:bg-white/6 hover:text-white">
            <KeyRoundIcon className="size-3.5" aria-hidden="true" />Senha
          </Link>
          <button
            type="button"
            onClick={sair}
            disabled={saindo}
            className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-xs hover:bg-white/6 hover:text-white disabled:opacity-50"
          >
            <LogOutIcon className="size-3.5" aria-hidden="true" />Sair
          </button>
        </div>
      </div>
    </aside>
  );
}

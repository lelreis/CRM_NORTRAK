"use client";

import { LogoEmpresa } from "@/components/app-sidebar";
import { useEmpresa } from "@/components/empresa-context";

/** Moldura das telas de login e troca de senha: painel da marca + formulário. */
export function AuthLayout({ titulo, descricao, children }: { titulo: string; descricao: string; children: React.ReactNode }) {
  const e = useEmpresa();
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-brand-noite p-12 text-white lg:flex lg:flex-col">
        <LogoEmpresa />
        <div className="mt-auto max-w-sm">
          <div className="mb-6 h-12 w-0.5 bg-brand-teal" aria-hidden="true" />
          <p className="font-serif text-4xl leading-tight">
            Painel <span className="font-semibold">administrativo</span>
          </p>
          {e.descricao && <p className="mt-3 text-[15px] text-brand-claro">{e.descricao}</p>}
        </div>
      </aside>

      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 rounded-xl bg-brand-noite px-4 py-3 lg:hidden"><LogoEmpresa /></div>
          <h1 className="font-serif text-3xl font-semibold">{titulo}</h1>
          <p className="mt-2 text-[15px] text-muted-foreground">{descricao}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}

"use client";

import { LogoEmpresa } from "@/components/app-sidebar";
import { useEmpresa } from "@/components/empresa-context";

/** Moldura das telas de login e troca de senha: painel da marca + formulário. */
export function AuthLayout({ titulo, descricao, children }: { titulo: string; descricao: string; children: React.ReactNode }) {
  const e = useEmpresa();
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-brand-noite p-12 text-white lg:flex lg:flex-col">
        {/* Marca d'água: empresa/marca-dagua.svg (ou .png). Sem o arquivo, o fundo fica liso. */}
        <div
          className="pointer-events-none absolute -bottom-8 -right-20 h-[680px] max-h-[75%] w-[480px] bg-contain bg-center bg-no-repeat opacity-[0.07]"
          style={{ backgroundImage: "url(/marca/marca-dagua)" }}
          aria-hidden="true"
        />
        <LogoEmpresa className="relative [&_img]:h-24 [&_img]:max-w-80" />
        <div className="relative mt-auto max-w-sm">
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

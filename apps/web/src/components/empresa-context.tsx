"use client";

import { createContext, useContext } from "react";

export type EmpresaPublica = {
  nome: string;
  nomeCurto: string;
  descricao: string;
  emailExemplo: string;
  temLogo: boolean;
  origens: string[];
  motivosCancelamento: string[];
};

const Ctx = createContext<EmpresaPublica | null>(null);

export function EmpresaProvider({ valor, children }: { valor: EmpresaPublica; children: React.ReactNode }) {
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

/** Nome, logo e listas da empresa (empresa/empresa.json). */
export function useEmpresa() {
  const e = useContext(Ctx);
  if (!e) throw new Error("useEmpresa fora do EmpresaProvider");
  return e;
}

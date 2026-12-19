"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEmpresa } from "@/components/empresa-context";
import { NativeSelect } from "@/components/ui/input";

/** Filtro "Origem do cliente" da lista de clientes (mantém busca e status). */
export function OrigemFiltro() {
  const { origens } = useEmpresa();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <NativeSelect
      aria-label="Filtrar por origem do cliente"
      value={params.get("origem") ?? ""}
      onChange={(e) => {
        const p = new URLSearchParams(params);
        if (e.target.value) p.set("origem", e.target.value);
        else p.delete("origem");
        p.delete("pagina");
        router.push(`${pathname}${p.size ? `?${p}` : ""}`);
      }}
      className="h-9 w-52"
    >
      <option value="">Todas as origens</option>
      {origens.map((o) => <option key={o} value={o}>{o}</option>)}
    </NativeSelect>
  );
}

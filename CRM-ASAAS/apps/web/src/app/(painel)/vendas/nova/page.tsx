import type { Metadata } from "next";
import { PageHeader } from "@/components/shared";
import { NovaVenda } from "./nova-venda";

export const metadata: Metadata = { title: "Nova venda" };

export default function NovaVendaPage() {
  return (
    <>
      <PageHeader
        titulo="Nova venda"
        descricao="Cliente e plano numa tela só. No final sai o link de pagamento para enviar ao cliente."
      />
      <NovaVenda />
    </>
  );
}

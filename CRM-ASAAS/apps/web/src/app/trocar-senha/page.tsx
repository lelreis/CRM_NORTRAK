import type { Metadata } from "next";
import { usuarioLogado } from "@/lib/api-server";
import { AuthLayout } from "@/components/auth-layout";
import { TrocarSenhaForm } from "./trocar-senha-form";

export const metadata: Metadata = { title: "Trocar senha" };
export const dynamic = "force-dynamic";

export default async function TrocarSenhaPage() {
  const u = await usuarioLogado();
  return (
    <AuthLayout
      titulo={u.trocarSenha ? "Crie sua senha" : "Trocar senha"}
      descricao={
        u.trocarSenha
          ? `Olá, ${u.nome.split(" ")[0]}. Você entrou com uma senha temporária. Defina uma senha pessoal para continuar.`
          : "Informe a senha atual e escolha uma nova."
      }
    >
      <TrocarSenhaForm obrigatoria={u.trocarSenha} />
    </AuthLayout>
  );
}

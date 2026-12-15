import type { Metadata } from "next";
import { AuthLayout } from "@/components/auth-layout";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  // só aceita caminhos internos (evita redirecionar para outro site)
  const destino = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return (
    <AuthLayout titulo="Entrar" descricao="Acesse com o e-mail e a senha cadastrados pelo administrador.">
      <LoginForm destino={destino} />
    </AuthLayout>
  );
}

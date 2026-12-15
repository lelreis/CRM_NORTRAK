import { redirect } from "next/navigation";
import { usuarioLogado } from "@/lib/api-server";
import { AppSidebar } from "@/components/app-sidebar";

export const dynamic = "force-dynamic";

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  // valida a sessão na API; sem sessão válida → /login, senha temporária → /trocar-senha
  const usuario = await usuarioLogado();
  if (usuario.trocarSenha) redirect("/trocar-senha");

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <AppSidebar usuario={usuario} />
      <main className="min-w-0 flex-1 px-5 pb-12 pt-7 md:px-10">
        <div className="mx-auto flex max-w-310 flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}

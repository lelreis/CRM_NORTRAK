import type { Metadata } from "next";
import { ShieldAlertIcon } from "lucide-react";
import { apiServer as api, usuarioLogado } from "@/lib/api-server";
import type { MapeamentoLinha, PadraoNotificacoes, PadroesCobranca, Plano, Produto, Usuario } from "@/lib/types";
import { ErroApi, PageHeader, carregar } from "@/components/shared";
import { GestaoTabs } from "./gestao-tabs";

export const metadata: Metadata = { title: "Gestão" };
export const dynamic = "force-dynamic";

export default async function GestaoPage() {
  const eu = await usuarioLogado();
  if (eu.perfil !== "ADMIN") {
    return (
      <>
        <PageHeader titulo="Gestão" />
        <div className="flex items-start gap-3 rounded-2xl border bg-card p-5">
          <ShieldAlertIcon className="mt-0.5 size-5 text-muted-foreground" aria-hidden="true" />
          <div>
            <div className="font-semibold">Acesso restrito</div>
            <p className="mt-1 text-sm text-muted-foreground">Apenas administradores podem gerenciar planos, usuários e configurações.</p>
          </div>
        </div>
      </>
    );
  }

  const [r, erro] = await carregar(() =>
    Promise.all([
      api<Plano[]>("/planos"),
      api<Produto[]>("/produtos"),
      api<Usuario[]>("/usuarios"),
      api<{ linhas: MapeamentoLinha[]; planos: { id: string; nome: string; valor: number; produto: { nome: string } }[] }>("/asaas/mapeamento-planos"),
      api<PadroesCobranca>("/configuracoes/cobranca"),
      api<PadraoNotificacoes>("/configuracoes/notificacoes"),
    ]),
  );
  return (
    <>
      <PageHeader titulo="Gestão" descricao="Produtos e planos, padrões de cobrança, notificações e usuários do painel." />
      {erro || !r ? (
        <ErroApi mensagem={erro ?? ""} />
      ) : (
        <GestaoTabs planos={r[0]} produtos={r[1]} usuarios={r[2]} euId={eu.id} mapeamento={r[3]} padroes={r[4]} notificacoes={r[5]} />
      )}
    </>
  );
}

"use client";

import { useState, useTransition } from "react";
import { EyeIcon, EyeOffIcon, LoaderCircleIcon } from "lucide-react";
import { enviar } from "@/lib/api";
import type { UsuarioLogado } from "@/lib/types";
import { useEmpresa } from "@/components/empresa-context";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export function LoginForm({ destino }: { destino: string }) {
  const { emailExemplo } = useEmpresa();
  const [erro, setErro] = useState<string | null>(null);
  const [ver, setVer] = useState(false);
  const [entrando, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setErro(null);
        startTransition(async () => {
          try {
            const { usuario } = await enviar<{ usuario: UsuarioLogado }>("/auth/login", "POST", {
              email: f.get("email"),
              senha: f.get("senha"),
            });
            // navegação completa para o servidor ler o cookie novo
            window.location.href = usuario.trocarSenha ? "/trocar-senha" : destino;
          } catch (err) {
            setErro(err instanceof Error ? err.message : "Não foi possível entrar.");
          }
        });
      }}
    >
      <Label>
        E-mail
        <Input name="email" type="email" autoComplete="username" required autoFocus placeholder={emailExemplo} />
      </Label>
      <Label>
        Senha
        <span className="relative">
          <Input name="senha" type={ver ? "text" : "password"} autoComplete="current-password" required className="pr-12" />
          <button
            type="button"
            onClick={() => setVer((v) => !v)}
            aria-label={ver ? "Ocultar senha" : "Mostrar senha"}
            className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {ver ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
          </button>
        </span>
      </Label>

      {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}

      <Button type="submit" size="lg" disabled={entrando} className="mt-2">
        {entrando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
        Entrar
      </Button>
      <p className="text-center text-[13px] text-muted-foreground">Esqueceu a senha? Peça ao administrador para redefinir.</p>
    </form>
  );
}

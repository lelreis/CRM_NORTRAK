"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckIcon, CircleIcon, LoaderCircleIcon } from "lucide-react";
import { enviar } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function TrocarSenhaForm({ obrigatoria }: { obrigatoria: boolean }) {
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();

  const regras = [
    { ok: nova.length >= 10, label: "Pelo menos 10 caracteres" },
    { ok: /[A-Za-zÀ-ÿ]/.test(nova) && /\d/.test(nova), label: "Letras e números" },
    { ok: nova.length > 0 && nova === confirma, label: "Confirmação igual" },
  ];

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const senhaAtual = new FormData(e.currentTarget).get("senhaAtual");
        if (!regras.every((r) => r.ok)) return setErro("Confira os requisitos da nova senha.");
        setErro(null);
        startTransition(async () => {
          try {
            await enviar("/auth/trocar-senha", "POST", { senhaAtual, novaSenha: nova });
            window.location.href = "/";
          } catch (err) {
            setErro(err instanceof Error ? err.message : "Não foi possível trocar a senha.");
          }
        });
      }}
    >
      <Label>
        {obrigatoria ? "Senha temporária" : "Senha atual"}
        <Input name="senhaAtual" type="password" autoComplete="current-password" required autoFocus />
      </Label>
      <Label>
        Nova senha
        <Input type="password" autoComplete="new-password" required value={nova} onChange={(e) => setNova(e.target.value)} />
      </Label>
      <Label>
        Confirme a nova senha
        <Input type="password" autoComplete="new-password" required value={confirma} onChange={(e) => setConfirma(e.target.value)} />
      </Label>

      <ul className="flex flex-col gap-1.5 text-[13px]" aria-label="Requisitos da senha">
        {regras.map((r) => (
          <li key={r.label} className={cn("flex items-center gap-2", r.ok ? "text-success-foreground" : "text-muted-foreground")}>
            {r.ok ? <CheckIcon className="size-3.5" aria-hidden="true" /> : <CircleIcon className="size-3.5" aria-hidden="true" />}
            {r.label}
            <span className="sr-only">{r.ok ? "atendido" : "pendente"}</span>
          </li>
        ))}
      </ul>

      {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}

      <Button type="submit" size="lg" disabled={salvando} className="mt-2">
        {salvando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
        Salvar nova senha
      </Button>
      {!obrigatoria && (
        <Button variant="ghost" asChild><Link href="/">Voltar ao painel</Link></Button>
      )}
    </form>
  );
}

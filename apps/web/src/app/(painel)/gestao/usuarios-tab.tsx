"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, CopyIcon, KeyRoundIcon, LockIcon } from "lucide-react";
import { enviar } from "@/lib/api";
import { data, iniciais } from "@/lib/format";
import type { Perfil, Usuario } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar } from "@/components/shared";

type Credencial = { nome: string; email: string; senha: string; titulo: string };

export function UsuariosTab({
  usuarios,
  euId,
  novoAberto,
  setNovoAberto,
}: {
  usuarios: Usuario[];
  euId: string;
  novoAberto: boolean;
  setNovoAberto: (v: boolean) => void;
}) {
  const router = useRouter();
  const [credencial, setCredencial] = useState<Credencial | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, startTransition] = useTransition();

  const agir = (fn: () => Promise<void>) =>
    startTransition(async () => {
      setErro(null);
      try {
        await fn();
        router.refresh();
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Erro inesperado");
      }
    });

  return (
    <>
      {erro && <p role="alert" className="mb-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}
      <Card className="overflow-hidden">
        <Table className="min-w-190">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Usuário</TableHead>
              <TableHead>Perfil</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Último acesso</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {usuarios.map((u) => {
              const eu = u.id === euId;
              const bloqueado = u.bloqueadoAte && new Date(u.bloqueadoAte) > new Date();
              return (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar iniciais={iniciais(u.nome)} className="bg-brand-lilas text-white" />
                      <div>
                        <div className="font-medium">{u.nome}{eu && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(você)</span>}</div>
                        <div className="text-xs text-muted-foreground">{u.email}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <label className="sr-only" htmlFor={`perfil-${u.id}`}>Perfil de {u.nome}</label>
                    <NativeSelect
                      id={`perfil-${u.id}`}
                      value={u.perfil}
                      disabled={eu || ocupado}
                      onChange={(e) => agir(async () => { await enviar(`/usuarios/${u.id}`, "PATCH", { perfil: e.target.value as Perfil }); })}
                      className="h-9 w-40 text-[13px]"
                    >
                      <option value="ADMIN">Administrador</option>
                      <option value="OPERADOR">Operador</option>
                    </NativeSelect>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {u.ativo ? <Badge variant="success">Ativo</Badge> : <Badge variant="secondary">Desativado</Badge>}
                      {u.trocarSenha && u.ativo && <Badge variant="warning">Senha temporária</Badge>}
                      {bloqueado && <Badge variant="destructive"><LockIcon aria-hidden="true" />Bloqueado</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{u.ultimoLoginEm ? data(u.ultimoLoginEm) : "Nunca"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <div className="inline-flex gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={ocupado}
                        onClick={() =>
                          agir(async () => {
                            const r = await enviar<{ senhaTemporaria: string }>(`/usuarios/${u.id}/redefinir-senha`, "POST");
                            setCredencial({ nome: u.nome, email: u.email, senha: r.senhaTemporaria, titulo: "Senha redefinida" });
                          })
                        }
                      >
                        <KeyRoundIcon aria-hidden="true" />Redefinir senha
                      </Button>
                      {!eu && (
                        <Button
                          size="sm"
                          variant={u.ativo ? "outline-destructive" : "outline"}
                          disabled={ocupado}
                          onClick={() => agir(async () => { await enviar(`/usuarios/${u.id}`, "PATCH", { ativo: !u.ativo }); })}
                        >
                          {u.ativo ? "Desativar" : "Reativar"}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <NovoUsuarioDialog
        aberto={novoAberto}
        fechar={() => setNovoAberto(false)}
        criado={(c) => { setNovoAberto(false); setCredencial(c); router.refresh(); }}
      />
      <CredencialDialog credencial={credencial} fechar={() => setCredencial(null)} />
    </>
  );
}

function NovoUsuarioDialog({ aberto, fechar, criado }: { aberto: boolean; fechar: () => void; criado: (c: Credencial) => void }) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, startTransition] = useTransition();
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) { setErro(null); fechar(); } }}>
      <DialogContent>
        <form
          className="flex flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const body = { nome: f.get("nome"), email: f.get("email"), perfil: f.get("perfil") };
            startTransition(async () => {
              try {
                const r = await enviar<{ usuario: Usuario; senhaTemporaria: string }>("/usuarios", "POST", body);
                criado({ nome: r.usuario.nome, email: r.usuario.email, senha: r.senhaTemporaria, titulo: "Usuário criado" });
              } catch (err) {
                setErro(err instanceof Error ? err.message : "Erro ao criar usuário");
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Novo usuário</DialogTitle>
            <DialogDescription>Uma senha temporária será gerada. No primeiro acesso a pessoa cria a própria senha.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 px-6 py-5">
            <Label>Nome<Input name="nome" required minLength={2} autoComplete="off" /></Label>
            <Label>E-mail<Input name="email" type="email" required autoComplete="off" /></Label>
            <Label>
              Perfil
              <NativeSelect name="perfil" defaultValue="OPERADOR">
                <option value="OPERADOR">Operador: clientes, vendas e cobranças</option>
                <option value="ADMIN">Administrador: tudo, incluindo Gestão</option>
              </NativeSelect>
            </Label>
            {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
            <Button type="submit" disabled={salvando}>Criar usuário</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CredencialDialog({ credencial, fechar }: { credencial: Credencial | null; fechar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <Dialog open={!!credencial} onOpenChange={(o) => { if (!o) { setCopiado(false); fechar(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{credencial?.titulo}</DialogTitle>
          <DialogDescription>
            Envie estes dados para {credencial?.nome} por um canal seguro. A senha aparece só agora e precisa ser trocada no primeiro acesso.
          </DialogDescription>
        </DialogHeader>
        <dl className="mx-6 my-5 flex flex-col gap-3 rounded-xl bg-background p-4">
          <div><dt className="text-xs text-muted-foreground">E-mail</dt><dd className="text-sm font-medium">{credencial?.email}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Senha temporária</dt><dd className="font-mono text-lg font-semibold tracking-wide">{credencial?.senha}</dd></div>
        </dl>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(`E-mail: ${credencial?.email}\nSenha temporária: ${credencial?.senha}`);
              setCopiado(true);
            }}
          >
            {copiado ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
            {copiado ? "Copiado" : "Copiar"}
          </Button>
          <Button onClick={fechar}>Concluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserPlusIcon } from "lucide-react";
import { api, enviar } from "@/lib/api";
import { mascaraCpfCnpj } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Cadastro = { id: string; nome: string; documento: string | null; email: string | null; veiculos: number; conflito: boolean };
type Lista = { empresas: Cadastro[]; usuarios: Cadastro[] };

/**
 * "Trazer clientes da Softruck": cria no CRM, como COBRANÇA EXTERNA, quem está na Softruck e ainda não é cliente aqui.
 * Nada é alterado na Softruck nem no Asaas. Clientes externos ficam fora do MRR, da inadimplência e do faturamento.
 */
export function TrazerClientesSoftruck({ admin }: { admin: boolean }) {
  const router = useRouter();
  const [ativo, setAtivo] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<Lista | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ criados: number; pulados: string[] } | null>(null);
  const [ocupado, iniciar] = useTransition();

  useEffect(() => {
    if (!admin) return;
    api<{ ativo: boolean }>("/softruck/importacao").then((s) => setAtivo(s.ativo)).catch(() => {});
  }, [admin]);

  if (!admin || !ativo) return null;

  function abrir() {
    setAberto(true);
    setErro(null);
    setResultado(null);
    setLista(null);
    api<Lista>("/softruck/sem-cliente")
      .then((l) => {
        setLista(l);
        // empresas vêm marcadas; pessoas não, porque entre elas podem estar funcionários
        setMarcados(new Set(l.empresas.filter((e) => !e.conflito).map((e) => `e:${e.id}`)));
      })
      .catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar"));
  }

  const alternar = (k: string) =>
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const confirmar = () =>
    iniciar(async () => {
      setErro(null);
      try {
        const corpo = {
          empresas: [...marcados].filter((k) => k.startsWith("e:")).map((k) => k.slice(2)),
          usuarios: [...marcados].filter((k) => k.startsWith("u:")).map((k) => k.slice(2)),
        };
        setResultado(await enviar<{ criados: number; pulados: string[] }>("/softruck/criar-clientes", "POST", corpo));
        router.refresh();
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Erro inesperado");
      }
    });

  const vazio = lista && lista.empresas.length + lista.usuarios.length === 0;

  return (
    <>
      <Button variant="outline" onClick={abrir}><UserPlusIcon aria-hidden="true" />Trazer clientes da Softruck</Button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Trazer clientes da Softruck</DialogTitle>
            <DialogDescription>
              Cadastros da Softruck que ainda não são clientes no CRM. Os marcados entram como <strong>cobrança externa</strong>: aparecem em Clientes com os veículos, mas ficam fora do MRR, da inadimplência e do faturamento. Nada muda na Softruck nem no Asaas.
            </DialogDescription>
          </DialogHeader>

          <div className="flex max-h-[60vh] flex-col gap-5 overflow-y-auto px-6 py-5">
            {erro && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{erro}</p>}
            {!lista && !erro && <p className="text-sm text-muted-foreground">Carregando…</p>}
            {vazio && <p className="text-sm text-muted-foreground">Todos os cadastros da Softruck já estão no CRM. Se faltar alguém, use “Sincronizar com Softruck” antes.</p>}

            {resultado ? (
              <div className="rounded-xl bg-success px-4 py-3 text-sm text-success-foreground" role="status">
                {resultado.criados} cliente(s) criado(s) como cobrança externa.
                {resultado.pulados.length > 0 && (
                  <ul className="mt-2 list-disc pl-5 text-foreground">{resultado.pulados.map((p) => <li key={p}>{p}</li>)}</ul>
                )}
              </div>
            ) : (
              lista && (
                <>
                  <Grupo titulo="Empresas (CNPJ)" prefixo="e" itens={lista.empresas} marcados={marcados} alternar={alternar} />
                  <Grupo
                    titulo="Pessoas (CPF)"
                    dica="Desmarcados por padrão: aqui também aparecem os funcionários da empresa. Marque só quem é cliente."
                    prefixo="u"
                    itens={lista.usuarios}
                    marcados={marcados}
                    alternar={alternar}
                  />
                </>
              )
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)}>{resultado ? "Fechar" : "Cancelar"}</Button>
            {!resultado && lista && !vazio && (
              <Button onClick={confirmar} disabled={ocupado || marcados.size === 0}>
                {ocupado ? "Criando…" : `Criar ${marcados.size} cliente(s)`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Grupo({ titulo, dica, prefixo, itens, marcados, alternar }: {
  titulo: string; dica?: string; prefixo: "e" | "u"; itens: Cadastro[]; marcados: Set<string>; alternar: (k: string) => void;
}) {
  if (!itens.length) return null;
  return (
    <section>
      <h3 className="text-sm font-semibold">{titulo} <span className="font-normal text-muted-foreground">({itens.length})</span></h3>
      {dica && <p className="mt-0.5 text-xs text-muted-foreground">{dica}</p>}
      <ul className="mt-2 divide-y rounded-xl border">
        {itens.map((i) => {
          const k = `${prefixo}:${i.id}`;
          return (
            <li key={i.id}>
              <label className={`flex items-center gap-3 px-3.5 py-2.5 text-sm ${i.conflito ? "opacity-60" : "cursor-pointer"}`}>
                <input type="checkbox" className="size-4 accent-primary" checked={marcados.has(k)} disabled={i.conflito} onChange={() => alternar(k)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{i.nome}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {i.documento ? mascaraCpfCnpj(i.documento) : "sem CPF/CNPJ"}{i.email ? ` · ${i.email}` : ""}
                  </span>
                </span>
                {i.conflito ? (
                  <Badge variant="warning">CPF/CNPJ já no CRM</Badge>
                ) : (
                  <span className="text-xs tabular-nums text-muted-foreground">{i.veiculos} veículo{i.veiculos === 1 ? "" : "s"}</span>
                )}
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
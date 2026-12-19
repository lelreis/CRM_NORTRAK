// Avisos automáticos que o Asaas manda ao cliente (e-mail, SMS, WhatsApp, voz).
// A configuração vive no Asaas, por cliente; o CRM lê, altera e guarda um "padrão" para aplicar em massa.
import { prisma } from "../lib/prisma.js";
import { asaas } from "../integrations/index.js";
import type { AlteracaoNotificacao, AsaasNotificacao } from "../integrations/asaas/asaas.provider.js";
import { RegraError } from "./gestao-assinaturas.js";

/** Uma linha da configuração (um aviso do Asaas). */
export type Notificacao = {
  id: string;
  evento: string;
  /** posição entre os avisos do mesmo evento (o Asaas pode ter 2 "aviso de vencimento", por exemplo) */
  ordem: number;
  ativo: boolean;
  /** dias antes (aviso de vencimento) ou depois (vencida) do vencimento */
  dias: number;
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
  voz: boolean;
  /** canais que o Asaas oferece neste aviso (ex.: voz só em cobrança vencida; linha digitável não tem WhatsApp) */
  canais: { whatsapp: boolean; voz: boolean };
};

export type Regra = Omit<Notificacao, "id">;

const bool = (v: unknown) => v === true;
const existe = (v: unknown) => typeof v === "boolean";

// ordem fixa de exibição, do primeiro ao último aviso da vida de uma cobrança
const ORDEM_EVENTOS = ["PAYMENT_CREATED", "PAYMENT_UPDATED", "PAYMENT_DUEDATE_WARNING", "SEND_LINHA_DIGITAVEL", "PAYMENT_OVERDUE", "PAYMENT_RECEIVED"];

function normalizar(lista: AsaasNotificacao[]): Notificacao[] {
  const ordenada = [...lista].sort(
    (a, b) =>
      (ORDEM_EVENTOS.indexOf(a.event) + 1 || 99) - (ORDEM_EVENTOS.indexOf(b.event) + 1 || 99) ||
      // aviso de vencimento: o mais antecipado primeiro; vencida: o mais cedo primeiro
      (a.event === "PAYMENT_DUEDATE_WARNING" ? b.scheduleOffset - a.scheduleOffset : a.scheduleOffset - b.scheduleOffset) ||
      a.id.localeCompare(b.id),
  );
  const contagem: Record<string, number> = {};
  return ordenada.map((n) => ({
    id: n.id,
    evento: n.event,
    ordem: (contagem[n.event] = (contagem[n.event] ?? -1) + 1),
    ativo: bool(n.enabled),
    dias: n.scheduleOffset ?? 0,
    email: bool(n.emailEnabledForCustomer),
    sms: bool(n.smsEnabledForCustomer),
    whatsapp: bool(n.whatsappEnabledForCustomer),
    voz: bool(n.phoneCallEnabledForCustomer),
    canais: { whatsapp: existe(n.whatsappEnabledForCustomer), voz: existe(n.phoneCallEnabledForCustomer) },
  }));
}

/** Monta a alteração. Só manda WhatsApp/voz quando o aviso de destino oferece esse canal. */
const paraAsaas = (id: string, r: Omit<Regra, "canais">, evento: string, canais: Notificacao["canais"]): AlteracaoNotificacao => ({
  id,
  enabled: r.ativo,
  emailEnabledForCustomer: r.email,
  smsEnabledForCustomer: r.sms,
  ...(canais.whatsapp ? { whatsappEnabledForCustomer: r.whatsapp } : {}),
  ...(canais.voz ? { phoneCallEnabledForCustomer: r.voz } : {}),
  // só esses dois eventos aceitam dias
  ...(evento === "PAYMENT_DUEDATE_WARNING" || evento === "PAYMENT_OVERDUE" ? { scheduleOffset: r.dias } : {}),
});

/** Mesma configuração? (só compara WhatsApp/voz onde o canal existe) */
const igual = (a: Omit<Regra, "canais">, b: Omit<Regra, "canais">, canais: Notificacao["canais"]) =>
  a.ativo === b.ativo && a.email === b.email && a.sms === b.sms && a.dias === b.dias &&
  (!canais.whatsapp || a.whatsapp === b.whatsapp) && (!canais.voz || a.voz === b.voz);

async function customerId(clienteId: string) {
  const c = await prisma.cliente.findUnique({ where: { id: clienteId }, select: { asaasCustomerId: true, removidoEm: true, nome: true } });
  if (!c) throw new RegraError("Cliente não encontrado.", 404);
  if (!c.asaasCustomerId) throw new RegraError("Este cliente ainda não está no Asaas.");
  if (c.removidoEm) throw new RegraError("Cliente removido.");
  return { id: c.asaasCustomerId, nome: c.nome };
}

// ---------- Por cliente ----------

export async function lerNotificacoesCliente(clienteId: string) {
  const { id } = await customerId(clienteId);
  const [cad, lista] = await Promise.all([asaas.buscarClienteAsaas(id), asaas.notificacoesDoCliente(id)]);
  return { ativas: !cad.notificationDisabled, notificacoes: normalizar(lista) };
}

export async function salvarNotificacoesCliente(clienteId: string, d: { ativas: boolean; notificacoes: Omit<Notificacao, "canais">[] }) {
  const { id } = await customerId(clienteId);
  const [cad, atuais] = await Promise.all([asaas.buscarClienteAsaas(id), asaas.notificacoesDoCliente(id)]);
  if (!cad.notificationDisabled !== d.ativas) await asaas.definirNotificacoesDesativadas(id, !d.ativas);

  // só manda o que mudou, e só ids que são deste cliente
  const porId = new Map(normalizar(atuais).map((n) => [n.id, n]));
  const alteracoes = d.notificacoes.flatMap((n) => {
    const a = porId.get(n.id);
    if (!a) return [];
    if (a.dias !== n.dias) {
      // valores aceitos pelo Asaas (o valor atual sempre pode ser mantido)
      const permitidos = a.evento === "PAYMENT_DUEDATE_WARNING" ? [0, 5, 10, 15, 30] : a.evento === "PAYMENT_OVERDUE" ? [1, 7, 15, 30] : [];
      if (!permitidos.includes(n.dias)) throw new RegraError(`Dias inválidos para este aviso. Use: ${permitidos.join(", ") || "não se aplica"}.`, 400);
    }
    return igual(a, n, a.canais) ? [] : [paraAsaas(n.id, n, a.evento, a.canais)];
  });
  await asaas.atualizarNotificacoes(id, alteracoes);
  return { alteradas: alteracoes.length, ...(await lerNotificacoesCliente(clienteId)) };
}

// ---------- Padrão ----------

export async function lerPadraoNotificacoes() {
  const c = await prisma.configuracaoNotificacoes.findUnique({ where: { id: "padrao" } });
  return {
    regras: (c?.regras as Regra[] | undefined) ?? null,
    aplicarNovos: c?.aplicarNovos ?? true,
    modelo: c?.modelo ?? null,
    usuario: c?.usuario ?? null,
    atualizadoEm: c?.updatedAt ?? null,
    aplicacao: progresso,
  };
}

/** Salva a configuração atual de um cliente como padrão. */
export async function salvarPadraoDoCliente(clienteId: string, usuario?: string) {
  const { id, nome } = await customerId(clienteId);
  const regras: Regra[] = normalizar(await asaas.notificacoesDoCliente(id)).map(({ id: _id, ...r }) => r);
  if (!regras.length) throw new RegraError("Este cliente não tem notificações no Asaas para usar como modelo.");
  await prisma.configuracaoNotificacoes.upsert({
    where: { id: "padrao" },
    create: { id: "padrao", regras, modelo: nome, usuario },
    update: { regras, modelo: nome, usuario },
  });
  return lerPadraoNotificacoes();
}

export async function definirAplicarNovos(aplicarNovos: boolean, usuario?: string) {
  const c = await prisma.configuracaoNotificacoes.findUnique({ where: { id: "padrao" } });
  if (!c) throw new RegraError("Salve um padrão primeiro (na ficha de um cliente: \"Usar como padrão\").");
  await prisma.configuracaoNotificacoes.update({ where: { id: "padrao" }, data: { aplicarNovos, usuario } });
  return lerPadraoNotificacoes();
}

/** Aplica as regras do padrão nas notificações de um cliente do Asaas (casando evento + ordem). */
export async function aplicarPadraoNoAsaas(asaasCustomerId: string, regras: Regra[]) {
  const atuais = normalizar(await asaas.notificacoesDoCliente(asaasCustomerId));
  const alteracoes = atuais.flatMap((n) => {
    const r = regras.find((x) => x.evento === n.evento && x.ordem === n.ordem);
    if (!r) return [];
    return igual(n, r, n.canais) ? [] : [paraAsaas(n.id, r, n.evento, n.canais)];
  });
  await asaas.atualizarNotificacoes(asaasCustomerId, alteracoes);
  return alteracoes.length;
}

/** Usado ao criar cliente pelo CRM: aplica o padrão se estiver configurado para clientes novos. */
export async function aplicarPadraoEmClienteNovo(asaasCustomerId: string) {
  const c = await prisma.configuracaoNotificacoes.findUnique({ where: { id: "padrao" } });
  if (!c || !c.aplicarNovos) return false;
  await aplicarPadraoNoAsaas(asaasCustomerId, c.regras as Regra[]);
  return true;
}

// ---------- Aplicar a todos (em segundo plano) ----------

type Progresso = {
  situacao: "EXECUTANDO" | "CONCLUIDA" | "FALHOU";
  total: number;
  feitos: number;
  alterados: number;
  falhas: number;
  iniciadaEm: string;
  concluidaEm: string | null;
  usuario: string | null;
  erro: string | null;
};
let progresso: Progresso | null = null;

export function aplicarPadraoATodos(usuario?: string) {
  if (progresso?.situacao === "EXECUTANDO") return { jaRodando: true, progresso };
  progresso = {
    situacao: "EXECUTANDO", total: 0, feitos: 0, alterados: 0, falhas: 0,
    iniciadaEm: new Date().toISOString(), concluidaEm: null, usuario: usuario ?? null, erro: null,
  };
  const p = progresso;
  void (async () => {
    try {
      const c = await prisma.configuracaoNotificacoes.findUnique({ where: { id: "padrao" } });
      if (!c) throw new Error("Nenhum padrão salvo.");
      const clientes = await prisma.cliente.findMany({
        where: { asaasCustomerId: { not: null }, removidoEm: null },
        select: { asaasCustomerId: true },
      });
      p.total = clientes.length;
      // um cliente por vez: respeita o limite de requisições do Asaas
      for (const cl of clientes) {
        try {
          if (await aplicarPadraoNoAsaas(cl.asaasCustomerId!, c.regras as Regra[])) p.alterados++;
        } catch {
          p.falhas++;
        }
        p.feitos++;
      }
      p.situacao = "CONCLUIDA";
    } catch (e) {
      p.situacao = "FALHOU";
      p.erro = e instanceof Error ? e.message : String(e);
    } finally {
      p.concluidaEm = new Date().toISOString();
    }
  })();
  return { jaRodando: false, progresso: p };
}

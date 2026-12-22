// Sincronização Asaas → CRM.
// 1) Clientes: cria/atualiza no CRM todos os clientes da conta Asaas (liga por ID do Asaas ou pelo CPF/CNPJ).
// 2) Assinaturas: importa as recorrências e liga cada cliente ao plano (pelo mapeamento descrição → plano).
// 3) Cobranças: importa o histórico completo (status, valor, forma de pagamento, link da fatura).
// 4) Status: recalcula o status de cada cliente a partir das cobranças.
// Roda em segundo plano (uma por vez); o painel acompanha o progresso.
import { randomUUID } from "node:crypto";
import type { StatusCliente } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { soDigitos } from "../lib/documento.js";
import { asaas } from "../integrations/index.js";
import type { AsaasCustomerCompleto } from "../integrations/asaas/asaas.provider.js";
import type { CobrancaExterna } from "../integrations/types.js";
import { importarExtrato } from "./extrato-asaas.js";
import { atualizarPlanoDoCliente, upsertAssinatura } from "./assinaturas.js";

export type Progresso = {
  id: string;
  situacao: "EXECUTANDO" | "CONCLUIDA" | "FALHOU";
  etapa: "clientes" | "assinaturas" | "cobrancas" | "status" | "fim";
  iniciadaEm: string;
  concluidaEm: string | null;
  usuario: string | null;
  clientes: { lidos: number; total: number | null; novos: number; atualizados: number; vinculadosPorCpf: number; semCpfPorDuplicidade: number };
  assinaturas: { lidas: number; total: number | null; novas: number; atualizadas: number; semCliente: number; semPlano: number; removidas: number };
  cobrancas: { lidas: number; total: number | null; novas: number; atualizadas: number; semCliente: number };
  statusRecalculados: number;
  erro: string | null;
};

let atual: Progresso | null = null;

const progressoVazio = (usuario: string | null): Progresso => ({
  id: randomUUID(),
  situacao: "EXECUTANDO",
  etapa: "clientes",
  iniciadaEm: new Date().toISOString(),
  concluidaEm: null,
  usuario,
  clientes: { lidos: 0, total: null, novos: 0, atualizados: 0, vinculadosPorCpf: 0, semCpfPorDuplicidade: 0 },
  assinaturas: { lidas: 0, total: null, novas: 0, atualizadas: 0, semCliente: 0, semPlano: 0, removidas: 0 },
  cobrancas: { lidas: 0, total: null, novas: 0, atualizadas: 0, semCliente: 0 },
  statusRecalculados: 0,
  erro: null,
});
const PAGINA = 100;
const pausa = () => new Promise((r) => setTimeout(r, 150)); // gentil com o limite de requisições do Asaas

export const progressoAtual = () => atual;

const data = (d: string | null | undefined) => (d ? new Date(`${d.slice(0, 10)}T12:00:00-03:00`) : null);
const vazio = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Inicia a sincronização em segundo plano. Retorna o progresso inicial ou o da que já está rodando. */
export function iniciarSincronizacao(usuario: string | undefined) {
  if (atual?.situacao === "EXECUTANDO") return { jaRodando: true, progresso: atual };
  atual = progressoVazio(usuario ?? null);
  const p = atual;
  void executar(p);
  return { jaRodando: false, progresso: p };
}

async function executar(p: Progresso) {
  await prisma.sincronizacaoAsaas.create({ data: { id: p.id, situacao: "EXECUTANDO", usuario: p.usuario } });
  const tocados = new Set<string>(); // clientes do CRM afetados nesta sincronização
  try {
    await sincronizarClientes(p, tocados);
    p.etapa = "assinaturas";
    await sincronizarAssinaturas(p, tocados);
    p.etapa = "cobrancas";
    await sincronizarCobrancas(p, tocados);
    p.etapa = "status";
    await recalcularStatus(p, tocados);
    // extrato (taxas) para o Faturamento; se falhar, não derruba a sincronização
    await importarExtrato().catch(() => {});
    p.etapa = "fim";
    p.situacao = "CONCLUIDA";
  } catch (e) {
    p.situacao = "FALHOU";
    p.erro = e instanceof Error ? e.message : String(e);
  } finally {
    p.concluidaEm = new Date().toISOString();
    const { id, situacao, erro, ...resumo } = p;
    await prisma.sincronizacaoAsaas
      .update({ where: { id }, data: { situacao, erro, concluidaEm: new Date(), resumo: resumo as object } })
      .catch(() => {});
  }
}

// ---------- 1) Clientes ----------
async function sincronizarClientes(p: Progresso, tocados: Set<string>) {
  for (let offset = 0; ; offset += PAGINA) {
    const r = await asaas.listarClientesAsaas({ offset, limit: PAGINA });
    p.clientes.total = r.totalCount;
    for (const c of r.data) {
      await upsertCliente(c, p, tocados);
      p.clientes.lidos++;
    }
    if (!r.hasMore) break;
    await pausa();
  }
}

async function upsertCliente(c: AsaasCustomerCompleto, p: Progresso, tocados: Set<string>) {
  const cpf = c.cpfCnpj ? soDigitos(c.cpfCnpj) || null : null;
  const dados = {
    nome: c.name,
    email: vazio(c.email)?.toLowerCase() ?? "",
    celular: vazio(c.mobilePhone) ? soDigitos(c.mobilePhone!) : null,
    telefone: vazio(c.phone) ? soDigitos(c.phone!) : null,
    cep: vazio(c.postalCode) ? soDigitos(c.postalCode!) : null,
    endereco: vazio(c.address),
    numero: vazio(c.addressNumber),
    complemento: vazio(c.complement),
    bairro: vazio(c.province),
    cidade: vazio(c.cityName),
    uf: vazio(c.state),
    observacoes: vazio(c.observations),
  };

  // 1º pelo ID do Asaas; 2º pelo CPF/CNPJ (cliente que já existia no CRM)
  let local = await prisma.cliente.findUnique({ where: { asaasCustomerId: c.id } });
  if (!local && cpf) {
    const porCpf = await prisma.cliente.findUnique({ where: { cpfCnpj: cpf } });
    if (porCpf && !porCpf.asaasCustomerId) {
      local = porCpf;
      p.clientes.vinculadosPorCpf++;
    }
  }

  // CPF já usado por outro cliente do CRM (o Asaas permite duplicar; o CRM não)
  let cpfFinal = cpf;
  if (cpf) {
    const dono = await prisma.cliente.findUnique({ where: { cpfCnpj: cpf }, select: { id: true } });
    if (dono && dono.id !== local?.id) {
      cpfFinal = null;
      p.clientes.semCpfPorDuplicidade++;
    }
  }

  const removido = c.deleted ? { removidoEm: local?.removidoEm ?? new Date() } : { removidoEm: null };

  if (local) {
    await prisma.cliente.update({
      where: { id: local.id },
      // estava como cobrança externa e foi achado no Asaas: passa a ser cliente Asaas
      data: { ...dados, cpfCnpj: cpfFinal ?? local.cpfCnpj, asaasCustomerId: c.id, cobranca: "ASAAS", ...removido },
    });
    p.clientes.atualizados++;
    tocados.add(local.id);
  } else {
    const novo = await prisma.cliente.create({
      data: {
        ...dados,
        cpfCnpj: cpfFinal,
        asaasCustomerId: c.id,
        createdAt: data(c.dateCreated) ?? new Date(),
        ...removido,
        observacoes:
          cpf && !cpfFinal
            ? [dados.observacoes, `CPF/CNPJ ${cpf} repetido no Asaas: já pertence a outro cliente do CRM.`].filter(Boolean).join("\n")
            : dados.observacoes,
      },
    });
    p.clientes.novos++;
    tocados.add(novo.id);
  }
}

// ---------- 2) Assinaturas ----------
async function sincronizarAssinaturas(p: Progresso, tocados: Set<string>) {
  const mapa = await mapaClientes();
  const vistas = new Set<string>();
  const comAssinatura = new Set<string>();

  for (let offset = 0; ; offset += PAGINA) {
    const r = await asaas.listarAssinaturasPagina({ offset, limit: PAGINA });
    p.assinaturas.total = r.total;
    for (const sub of r.dados) {
      p.assinaturas.lidas++;
      vistas.add(sub.id);
      const clienteId = mapa.get(sub.customer);
      if (!clienteId) {
        p.assinaturas.semCliente++;
        continue;
      }
      if (await upsertAssinatura(sub, clienteId)) p.assinaturas.novas++;
      else p.assinaturas.atualizadas++;
      comAssinatura.add(clienteId);
      tocados.add(clienteId);
    }
    if (!r.temMais) break;
    await pausa();
  }

  // assinaturas que sumiram do Asaas (removidas lá) ficam marcadas como removidas aqui
  const sumiram = await prisma.assinatura.findMany({
    where: { removida: false, asaasSubscriptionId: { notIn: [...vistas] } },
    select: { id: true, clienteId: true },
  });
  if (sumiram.length) {
    await prisma.assinatura.updateMany({ where: { id: { in: sumiram.map((x) => x.id) } }, data: { removida: true } });
    sumiram.forEach((x) => comAssinatura.add(x.clienteId));
    p.assinaturas.removidas = sumiram.length;
  }

  for (const id of comAssinatura) await atualizarPlanoDoCliente(id);
  p.assinaturas.semPlano = await prisma.assinatura.count({ where: { removida: false, planoId: null } });
}

/** ID do cliente no Asaas → ID no CRM. */
async function mapaClientes() {
  return new Map(
    (await prisma.cliente.findMany({ where: { asaasCustomerId: { not: null } }, select: { id: true, asaasCustomerId: true } }))
      .map((c) => [c.asaasCustomerId!, c.id]),
  );
}

// ---------- 3) Cobranças ----------
async function sincronizarCobrancas(p: Progresso, tocados: Set<string>) {
  const mapa = await mapaClientes(); // evita uma consulta por cobrança

  for (let offset = 0; ; offset += PAGINA) {
    const r = await asaas.listarCobrancasPagina({ offset, limit: PAGINA });
    p.cobrancas.total = r.total;
    for (const cb of r.dados) {
      const clienteId = mapa.get(cb.clienteExternoId);
      p.cobrancas.lidas++;
      if (!clienteId) {
        p.cobrancas.semCliente++;
        continue;
      }
      const novo = await upsertCobranca(cb, clienteId);
      if (novo) p.cobrancas.novas++;
      else p.cobrancas.atualizadas++;
      tocados.add(clienteId);
    }
    if (!r.temMais) break;
    await pausa();
  }
}

/** Cria ou atualiza a cobrança local a partir da do Asaas. Retorna true se criou. */
export async function upsertCobranca(cb: CobrancaExterna, clienteId: string) {
  const campos = {
    valor: cb.valor,
    metodo: cb.metodo,
    status: cb.status,
    vencimento: data(cb.vencimento)!,
    pagaEm: data(cb.pagaEm),
    descricao: cb.descricao,
    linkFatura: cb.linkFatura,
    asaasAssinaturaId: cb.assinaturaId,
    asaasParcelamentoId: cb.parcelamentoId ?? null,
    parcela: cb.parcela ?? null,
  };
  const existente = await prisma.cobranca.findUnique({ where: { asaasPaymentId: cb.id }, select: { id: true } });
  if (existente) {
    await prisma.cobranca.update({ where: { id: existente.id }, data: campos });
    return false;
  }
  await prisma.cobranca.create({ data: { ...campos, clienteId, asaasPaymentId: cb.id } });
  return true;
}

// ---------- 4) Status ----------
async function recalcularStatus(p: Progresso, tocados: Set<string>) {
  for (const id of tocados) {
    const c = await prisma.cliente.findUnique({
      where: { id },
      include: {
        cobrancas: { select: { status: true, pagaEm: true, vencimento: true } },
        assinaturas: { where: { removida: false, situacao: "ACTIVE" }, select: { id: true } },
      },
    });
    if (!c) continue;

    let status: StatusCliente = c.status;
    let ativadoEm = c.ativadoEm;
    const pagas = c.cobrancas.filter((x) => x.status === "PAGA");
    const vencidas = c.cobrancas.filter((x) => x.status === "VENCIDA");

    if (c.removidoEm) status = "CANCELADO";
    // cancelado (plano cancelado) continua cancelado até ganhar uma assinatura ativa
    else if (c.status === "CANCELADO" && !c.assinaturas.length) status = "CANCELADO";
    else if (vencidas.length) status = "INADIMPLENTE";
    else if (pagas.length) {
      status = "ATIVO";
      const primeira = pagas.map((x) => x.pagaEm ?? x.vencimento).sort((a, b) => a.getTime() - b.getTime())[0];
      ativadoEm ??= primeira ?? null;
    } else if (c.status !== "ATIVO") status = "AGUARDANDO_PAGAMENTO";

    if (status !== c.status || ativadoEm !== c.ativadoEm) {
      await prisma.cliente.update({
        where: { id },
        data: {
          status,
          ativadoEm,
          ...(status === "CANCELADO" ? { canceladoEm: c.canceladoEm ?? new Date() } : {}),
          // saiu do cancelamento (assinatura criada direto no Asaas): limpa o motivo
          ...(c.status === "CANCELADO" && status !== "CANCELADO" ? { canceladoEm: null, motivoCancelamento: null, detalheCancelamento: null, canceladoPor: null } : {}),
        },
      });
      p.statusRecalculados++;
    }
  }
}

/**
 * Importa UM cliente do Asaas para o CRM (usado pelo webhook quando chega cobrança
 * de um cliente criado fora do CRM, ex.: checkout). Retorna o cliente do CRM.
 */
export async function importarClienteAsaas(asaasId: string) {
  const c = await asaas.buscarClienteAsaas(asaasId);
  await upsertCliente(c, progressoVazio("webhook"), new Set());
  return prisma.cliente.findUnique({ where: { asaasCustomerId: asaasId } });
}

export async function ultimaSincronizacao() {
  return prisma.sincronizacaoAsaas.findFirst({ orderBy: { iniciadaEm: "desc" } });
}
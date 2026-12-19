import { prisma } from "../lib/prisma.js";
import type { CobrancaExterna, EventoPagamento } from "../integrations/types.js";
import { importarClienteAsaas, upsertCobranca } from "./sincronizacao-asaas.js";
import { atualizarPlanoDoCliente, importarAssinatura, upsertAssinatura } from "./assinaturas.js";
import type { AsaasSubscription } from "../integrations/asaas/asaas.provider.js";
import { agendarImportacaoExtrato } from "./extrato-asaas.js";

/** Encontra (ou cria) a cobrança local correspondente à cobrança do provedor. */
async function cobrancaLocal(c: CobrancaExterna) {
  const existente = await prisma.cobranca.findUnique({ where: { asaasPaymentId: c.id } });
  if (existente) {
    await upsertCobranca(c, existente.clienteId); // atualiza link, descrição e valores
    return { cobranca: existente, importado: false };
  }

  let cliente = await prisma.cliente.findFirst({
    where: {
      OR: [
        { asaasCustomerId: c.clienteExternoId },
        ...(c.referenciaInterna ? [{ id: c.referenciaInterna }] : []),
      ],
    },
  });
  // Cliente criado fora do CRM (checkout, painel do Asaas): busca no Asaas e cria no CRM
  let importado = false;
  if (!cliente && c.clienteExternoId?.startsWith("cus_")) {
    cliente = await importarClienteAsaas(c.clienteExternoId);
    importado = !!cliente;
  }
  if (!cliente) return null;

  await upsertCobranca(c, cliente.id);
  const cobranca = await prisma.cobranca.findUniqueOrThrow({ where: { asaasPaymentId: c.id } });
  return { cobranca, importado };
}

/**
 * Aplica um evento de pagamento no banco.
 * Pagamento confirmado → cobrança PAGA; cliente aguardando o 1º pagamento vira ATIVO
 * e inadimplente volta a ATIVO.
 */
export async function aplicarEvento(evento: EventoPagamento): Promise<string> {
  if (evento.tipo === "IGNORADO") return `ignorado (${evento.eventoOriginal})`;
  if (evento.tipo === "ASSINATURA") return aplicarAssinatura(evento);

  const local = await cobrancaLocal(evento.cobranca);
  if (!local) return "cliente não encontrado para esta cobrança";

  // cobrança de uma assinatura que o CRM ainda não conhece (ex.: venda nova pelo checkout)
  const subId = evento.cobranca.assinaturaId;
  if (subId && !(await prisma.assinatura.findUnique({ where: { asaasSubscriptionId: subId }, select: { id: true } }))) {
    await importarAssinatura(subId, local.cobranca.clienteId).catch(() => {});
  }
  const resultado = await aplicar(evento, local.cobranca);
  return local.importado ? `cliente importado do Asaas; ${resultado}` : resultado;
}

async function aplicar(
  evento: Exclude<EventoPagamento, { tipo: "IGNORADO" } | { tipo: "ASSINATURA" }>,
  cobranca: { id: string; clienteId: string; pagaEm: Date | null },
): Promise<string> {

  switch (evento.tipo) {
    case "PAGAMENTO_CRIADO":
      return "cobrança registrada";

    case "PAGAMENTO_ATUALIZADO":
      return "cobrança atualizada"; // os dados já foram gravados em cobrancaLocal()

    case "PAGAMENTO_REMOVIDO":
      await prisma.cobranca.update({ where: { id: cobranca.id }, data: { status: "CANCELADA" } });
      return "cobrança removida no Asaas";

    case "VISUALIZADA": {
      const em = new Date(evento.em);
      await prisma.cobranca.update({
        where: { id: cobranca.id },
        data: evento.onde === "FATURA" ? { faturaVistaEm: em } : { boletoVistoEm: em },
      });
      return evento.onde === "FATURA" ? "fatura visualizada pelo cliente" : "boleto visualizado pelo cliente";
    }

    case "PAGAMENTO_CONFIRMADO": {
      agendarImportacaoExtrato(); // a taxa da cobrança aparece no extrato do Asaas
      await prisma.cobranca.update({
        where: { id: cobranca.id },
        data: { status: "PAGA", pagaEm: cobranca.pagaEm ?? new Date() },
      });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: cobranca.clienteId } });
      if (cliente.status === "INADIMPLENTE") {
        await prisma.cliente.update({ where: { id: cliente.id }, data: { status: "ATIVO" } });
        return "pagamento confirmado, cliente regularizado";
      }
      if (cliente.status === "AGUARDANDO_PAGAMENTO") {
        await prisma.cliente.update({
          where: { id: cliente.id },
          data: { status: "ATIVO", ativadoEm: cliente.ativadoEm ?? cobranca.pagaEm ?? new Date() },
        });
        return "pagamento confirmado, cliente ativo";
      }
      return "pagamento confirmado";
    }

    case "PAGAMENTO_VENCIDO": {
      await prisma.cobranca.update({ where: { id: cobranca.id }, data: { status: "VENCIDA" } });
      await prisma.cliente.updateMany({
        where: { id: cobranca.clienteId, status: "ATIVO" },
        data: { status: "INADIMPLENTE" },
      });
      return "cobrança vencida";
    }

    case "PAGAMENTO_ESTORNADO":
      await prisma.cobranca.update({ where: { id: cobranca.id }, data: { status: "ESTORNADA" } });
      return "cobrança estornada";
  }
}

/** Assinatura criada/alterada/removida no Asaas (inclusive pelo painel): espelha no CRM na hora. */
async function aplicarAssinatura(evento: Extract<EventoPagamento, { tipo: "ASSINATURA" }>) {
  const s = evento.assinatura as unknown as AsaasSubscription;
  let cliente = await prisma.cliente.findUnique({ where: { asaasCustomerId: s.customer } });
  let importado = false;
  if (!cliente && s.customer.startsWith("cus_")) {
    cliente = await importarClienteAsaas(s.customer);
    importado = !!cliente;
  }
  if (!cliente) return "cliente da assinatura não encontrado";
  await upsertAssinatura({ ...s, deleted: evento.removida || !!s.deleted }, cliente.id);
  if (evento.removida) {
    // o Asaas remove junto as cobranças em aberto da assinatura
    await prisma.cobranca.updateMany({
      where: { asaasAssinaturaId: s.id, status: { in: ["PENDENTE", "VENCIDA"] } },
      data: { status: "CANCELADA" },
    });
  }
  await atualizarPlanoDoCliente(cliente.id);
  const acao = evento.removida ? "removida" : "atualizada";
  return importado ? `cliente importado do Asaas; assinatura ${acao}` : `assinatura ${acao}`;
}

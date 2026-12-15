// Anotações de cancelamento/reativação e volta do cliente cancelado ao fluxo.
// Módulo separado (sem importar os serviços de assinatura/cobrança) para não criar import circular.
import { prisma } from "../lib/prisma.js";
import { asaas } from "../integrations/index.js";

const diaSP = (d = new Date()) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(d);

/** Acrescenta uma linha nas observações (CRM + Asaas). Falha no Asaas não impede a operação. */
export async function anotar(cliente: { id: string; asaasCustomerId: string | null; observacoes: string | null }, linha: string) {
  const observacoes = [cliente.observacoes?.trim(), `${linha} em ${diaSP()}`].filter(Boolean).join("\n");
  let avisoAsaas: string | null = null;
  if (cliente.asaasCustomerId) {
    try {
      await asaas.anotarCliente(cliente.asaasCustomerId, observacoes);
    } catch (e) {
      avisoAsaas = `Não foi possível anotar no Asaas (${e instanceof Error ? e.message : "erro"}). A anotação ficou só no CRM.`;
    }
  }
  return { observacoes, avisoAsaas };
}

/**
 * Cliente cancelado que ganha nova assinatura/cobrança volta ao fluxo (aguarda o pagamento).
 * O motivo do cancelamento sai do cadastro, mas fica na auditoria e na anotação das observações.
 */
export async function reativarSeCancelado(clienteId: string) {
  const c = await prisma.cliente.findUnique({ where: { id: clienteId } });
  if (!c || c.status !== "CANCELADO") return false;
  const { observacoes } = c.motivoCancelamento ? await anotar(c, "REATIVADO") : { observacoes: c.observacoes };
  await prisma.cliente.update({
    where: { id: c.id },
    data: {
      status: "AGUARDANDO_PAGAMENTO",
      canceladoEm: null,
      motivoCancelamento: null,
      detalheCancelamento: null,
      canceladoPor: null,
      observacoes,
    },
  });
  return true;
}

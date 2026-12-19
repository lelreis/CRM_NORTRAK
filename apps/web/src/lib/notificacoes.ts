// Nomes e opções dos avisos automáticos do Asaas.

// nomes iguais aos da tela do cliente no Asaas
export const EVENTO_NOTIFICACAO: Record<string, { nome: string; dica: string }> = {
  PAYMENT_CREATED: { nome: "Criação de novas cobranças", dica: "Quando uma cobrança é gerada (inclusive as da assinatura)." },
  PAYMENT_UPDATED: { nome: "Alteração no valor ou vencimento", dica: "Quando o valor ou a data de vencimento muda." },
  PAYMENT_DUEDATE_WARNING: { nome: "Cobrança antes do vencimento", dica: "Lembrete antes ou no dia do vencimento, se ainda não pagou." },
  SEND_LINHA_DIGITAVEL: { nome: "Linha digitável do boleto", dica: "No dia do vencimento, se o cliente ainda não imprimiu o boleto." },
  PAYMENT_OVERDUE: { nome: "Cobrança vencida", dica: "Atrasos e falhas no pagamento." },
  PAYMENT_RECEIVED: { nome: "Pagamento confirmado", dica: "Quando o pagamento da cobrança é confirmado." },
};

/** Dias aceitos pelo Asaas em cada evento (null = o evento não tem dias). */
export const DIAS_NOTIFICACAO: Record<string, number[] | null> = {
  PAYMENT_DUEDATE_WARNING: [0, 5, 10, 15, 30],
  PAYMENT_OVERDUE: [1, 7, 15, 30],
};

export function rotuloDias(evento: string, dias: number) {
  if (evento === "PAYMENT_DUEDATE_WARNING") return dias === 0 ? "No dia" : `${dias} dias antes`;
  // no Asaas: "Relembrar cobranças vencidas a cada X dias após o vencimento" (até 3 avisos)
  if (evento === "PAYMENT_OVERDUE") return dias === 0 ? "Ao vencer" : `A cada ${dias} dia${dias > 1 ? "s" : ""}`;
  return "";
}

export const CANAIS = [
  { campo: "email", nome: "E-mail" },
  { campo: "sms", nome: "SMS" },
  { campo: "whatsapp", nome: "WhatsApp" },
  { campo: "voz", nome: "Voz" },
] as const;

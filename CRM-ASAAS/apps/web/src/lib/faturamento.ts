// Nomes dos lançamentos do extrato do Asaas e cores dos gráficos do Faturamento.

export const GRUPO_TAXA_NOME = { COBRANCA: "Taxas de cobrança", NOTIFICACAO: "Notificações", OUTRAS: "Outras taxas" } as const;

const TIPOS: Record<string, string> = {
  PAYMENT_RECEIVED: "Cobrança recebida",
  PAYMENT_FEE: "Taxa da cobrança (boleto, cartão ou Pix)",
  PAYMENT_FEE_REVERSAL: "Estorno de taxa de cobrança",
  PIX_TRANSACTION_CREDIT_FEE: "Taxa de Pix recebido",
  PAYMENT_MESSAGING_NOTIFICATION_FEE: "Mensageria da fatura",
  PAYMENT_SMS_NOTIFICATION_FEE: "Notificação por SMS",
  PHONE_CALL_NOTIFICATION_FEE: "Notificação por voz",
  INSTANT_TEXT_MESSAGE_FEE: "Notificação por WhatsApp",
  PAYMENT_DUNNING_REQUEST_FEE: "Taxa de negativação",
  PAYMENT_DUNNING_RECEIVED_FEE: "Taxa de negativação recebida",
  PAYMENT_DUNNING_CANCELLATION_FEE: "Taxa de cancelamento de negativação",
  CHARGED_FEE_REFUND: "Devolução de taxa",
  TRANSFER: "Transferência",
  TRANSFER_FEE: "Taxa de transferência",
  TRANSFER_REVERSAL: "Estorno de transferência",
  BILL_PAYMENT: "Pagamento de conta",
  BILL_PAYMENT_FEE: "Taxa de pagamento de conta",
  INVOICE_FEE: "Taxa de nota fiscal",
  POSTAL_SERVICE_FEE: "Taxa de correios",
  CREDIT_BUREAU_REPORT: "Consulta Serasa",
  RECEIVABLE_ANTICIPATION_FEE: "Taxa de antecipação",
  RECEIVABLE_ANTICIPATION_GROSS_CREDIT: "Antecipação recebida",
  RECEIVABLE_ANTICIPATION_DEBIT: "Débito de antecipação",
  PAYMENT_REVERSAL: "Estorno de cobrança",
  PAYMENT_REFUND_CANCELLED: "Estorno cancelado",
  CHARGEBACK: "Chargeback",
  CHARGEBACK_REVERSAL: "Chargeback revertido",
  PIX_TRANSACTION_CREDIT: "Pix recebido",
  PIX_TRANSACTION_DEBIT: "Pix enviado",
  PIX_TRANSACTION_CREDIT_REFUND: "Pix devolvido",
  INTERNAL_TRANSFER_CREDIT: "Transferência interna recebida",
  INTERNAL_TRANSFER_DEBIT: "Transferência interna enviada",
};

/** "PAYMENT_SMS_NOTIFICATION_FEE" → "Notificação por SMS" (tipos novos aparecem com o código). */
export const nomeTipo = (t: string) => TIPOS[t] ?? t.toLowerCase().replace(/_/g, " ");

// Paleta categórica validada (claro): lilás, teal, laranja, magenta, azul — sempre nesta ordem.
export const SERIES = ["#6B57E8", "#00939E", "#D9730D", "#C93C7E", "#2F7FD0"] as const;

export const CATEGORIAS_SUGERIDAS = [
  "Aluguel", "Salários e encargos", "Comissões", "Marketing", "Fornecedores", "Software e sistemas",
  "Impostos", "Contabilidade", "Energia, água e internet", "Outros",
];

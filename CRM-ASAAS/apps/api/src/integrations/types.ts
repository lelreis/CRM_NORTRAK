// Contrato comum para provedores de pagamento.
// Hoje: Asaas. Para adicionar outro, implemente esta interface em
// src/integrations/<provedor>/ e registre em src/integrations/index.ts.

export type MetodoPagamento = "PIX" | "CARTAO_CREDITO" | "BOLETO" | "INDEFINIDO";

/** Erro devolvido por uma integração externa (ex.: Asaas recusou o CPF). */
export class IntegracaoError extends Error {
  constructor(
    public provedor: string,
    message: string,
    /** status HTTP devolvido pelo provedor (0 = sem conexão) */
    public status: number,
  ) {
    super(message);
  }
}

export interface DadosClienteExterno {
  nome: string;
  email: string;
  cpfCnpj: string;
  telefone?: string | null;
  celular?: string | null;
  cep?: string | null;
  endereco?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  observacoes?: string | null;
  /** grupo do cliente no Asaas (groupName) */
  grupo?: string | null;
  referenciaInterna: string; // id do cliente no nosso banco
}

export interface ClienteExterno {
  id: string;
  nome: string;
  email: string | null;
  cpfCnpj: string | null;
  cidade: string | null;
  uf: string | null;
  removido: boolean;
}

export interface NovaCobrancaExterna {
  clienteExternoId: string;
  valor: number;
  vencimento: string; // YYYY-MM-DD
  metodo: MetodoPagamento;
  descricao?: string;
  referenciaInterna?: string;
}

export interface CobrancaExterna {
  id: string;
  clienteExternoId: string;
  valor: number;
  status: "PENDENTE" | "PAGA" | "VENCIDA" | "ESTORNADA" | "CANCELADA";
  metodo: MetodoPagamento;
  vencimento: string;
  pagaEm: string | null;
  referenciaInterna: string | null;
  descricao: string | null;
  linkFatura: string | null;
  assinaturaId: string | null;
  /** parcelamento do Asaas (ins_...) e número da parcela, quando for parcelada */
  parcelamentoId?: string | null;
  parcela?: number | null;
}

export type EventoPagamento =
  | { tipo: "PAGAMENTO_CONFIRMADO"; cobranca: CobrancaExterna }
  | { tipo: "PAGAMENTO_VENCIDO"; cobranca: CobrancaExterna }
  | { tipo: "PAGAMENTO_ESTORNADO"; cobranca: CobrancaExterna }
  | { tipo: "PAGAMENTO_CRIADO"; cobranca: CobrancaExterna }
  | { tipo: "VISUALIZADA"; onde: "FATURA" | "BOLETO"; em: string; cobranca: CobrancaExterna }
  /** cobrança alterada ou restaurada no provedor: só atualiza os dados */
  | { tipo: "PAGAMENTO_ATUALIZADO"; cobranca: CobrancaExterna }
  /** cobrança removida no provedor */
  | { tipo: "PAGAMENTO_REMOVIDO"; cobranca: CobrancaExterna }
  /** assinatura criada/alterada/removida no provedor (objeto como o provedor envia) */
  | { tipo: "ASSINATURA"; removida: boolean; assinatura: Record<string, unknown> & { id: string; customer: string } }
  | { tipo: "IGNORADO"; eventoOriginal: string };

export interface PaymentProvider {
  readonly nome: string;
  criarCliente(dados: DadosClienteExterno): Promise<ClienteExterno>;
  atualizarCliente(id: string, dados: DadosClienteExterno): Promise<ClienteExterno>;
  buscarCliente(id: string): Promise<ClienteExterno>;
  removerCliente(id: string): Promise<void>;
  restaurarCliente(id: string): Promise<ClienteExterno>;
  criarCobranca(dados: NovaCobrancaExterna): Promise<CobrancaExterna>;
  buscarCobranca(id: string): Promise<CobrancaExterna>;
  listarCobrancas(params?: { offset?: number; limit?: number }): Promise<CobrancaExterna[]>;
  /** Valida a origem do webhook. Retorna false se não for confiável. */
  validarWebhook(headers: Record<string, string | string[] | undefined>): boolean;
  /** Converte o payload do provedor em um evento padronizado. */
  interpretarWebhook(body: unknown): { eventoOriginal: string; externoId: string | null; evento: EventoPagamento };
}

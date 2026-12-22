// Formatos devolvidos pela API (apps/api/src/routes)

export type StatusCliente = "AGUARDANDO_PAGAMENTO" | "ATIVO" | "INADIMPLENTE" | "CANCELADO";
export type StatusCobranca = "PENDENTE" | "PAGA" | "VENCIDA" | "ESTORNADA" | "CANCELADA";
export type Metodo = "PIX" | "CARTAO_CREDITO" | "BOLETO" | "INDEFINIDO";
export type Periodicidade = "MENSAL" | "TRIMESTRAL" | "SEMESTRAL" | "ANUAL";

export interface Dashboard {
  kpis: {
    clientesAtivos: number;
    clientesAtivosVariacao: number | null;
    mrr: number;
    mrrVariacao: number | null;
    novosClientes30d: number;
    valorNovosClientes30d: number;
    taxaCancelamento: number;
    inadimplentes: number;
    valorInadimplencia: number;
    ltv: number;
    tempoMedioDias: number;
    cac: number | null;
  };
  faturamentoMensal: { mes: string; valor: number }[];
  novosPorMes: { mes: string; novos: number; cancelamentos: number }[];
  aguardandoPagamento: { id: string; cliente: string; plano: string; produto: string; desde: string }[];
  ultimosPagamentos: { id: string; cliente: string; valor: number; metodo: Metodo; pagaEm: string }[];
}

/** ASAAS = cobrado pelo Asaas · EXTERNA = paga por fora (status manual, fora dos números financeiros) */
export type CobrancaCliente = "ASAAS" | "EXTERNA";

export interface ClienteLista {
  id: string;
  nome: string;
  email: string;
  cpfCnpj: string | null;
  status: StatusCliente;
  cobranca: CobrancaCliente;
  plano: string | null;
  produto: string | null;
  asaasCustomerId: string | null;
  removidoEm: string | null;
  clienteDesde: string;
  origem: string | null;
  vendedor: string | null;
}

/** Campos editáveis do cadastro (iguais aos enviados ao Asaas). */
export interface ClienteCadastro {
  nome: string;
  email: string;
  cpfCnpj: string | null;
  celular: string | null;
  telefone: string | null;
  cep: string | null;
  endereco: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  observacoes: string | null;
  grupoAsaas: string | null;
  /** origem do cliente (marketing) */
  origem: string | null;
  /** quem fez a venda */
  vendedor: string | null;
}

export interface AssinaturaResumo {
  id: string;
  asaasSubscriptionId: string;
  descricao: string | null;
  plano: string | null;
  valor: number;
  ciclo: string;
  metodo: Metodo;
  situacao: "ACTIVE" | "INACTIVE" | "EXPIRED" | string;
  proximoVencimento: string | null;
  planoId: string | null;
  fimEm: string | null;
}

/** Multa (%), juros (% ao mês) e desconto (% até X dias antes do vencimento). */
export interface Encargos {
  multa: number;
  juros: number;
  desconto: number;
  descontoDias: number;
}

/** Gestão → Padrões de cobrança. */
export interface PadroesCobranca extends Encargos {
  /** true = o CRM não envia multa/juros; vale a configuração da conta no Asaas */
  usarPadraoAsaas: boolean;
  grupoClientePadrao: string | null;
  atualizadoEm: string | null;
  usuario: string | null;
}

export interface OpcoesAssinatura {
  planos: { id: string; nome: string; valor: number; periodicidade: Periodicidade; produto: { nome: string } }[];
  padroes: PadroesCobranca;
}

/** Cobrança em aberto devolvida ao criar/editar uma assinatura (link para enviar ao cliente). */
export interface CobrancaAberta {
  linkPagamento: string | null;
  vencimento: string;
  valor: number;
}

/** Uma linha do mapeamento "descrição da assinatura no Asaas → plano do CRM". */
export interface MapeamentoLinha {
  chave: string;
  descricao: string | null;
  assinaturas: number;
  ativas: number;
  valorMin: number;
  valorMax: number;
  planoId: string | null;
  sugestaoPlanoId: string | null;
}

export interface ClienteDetalhe extends ClienteCadastro {
  id: string;
  status: StatusCliente;
  cobranca: CobrancaCliente;
  cidade: string | null;
  uf: string | null;
  asaasCustomerId: string | null;
  removidoEm: string | null;
  createdAt: string;
  ativadoEm: string | null;
  canceladoEm: string | null;
  motivoCancelamento: string | null;
  detalheCancelamento: string | null;
  canceladoPor: string | null;
  plano: { nome: string; valor: number; periodicidade: Periodicidade; produto: { nome: string } } | null;
  assinaturas: AssinaturaResumo[];
  cobrancas: {
    id: string;
    valor: number;
    metodo: Metodo;
    status: StatusCobranca;
    vencimento: string;
    pagaEm: string | null;
    descricao: string | null;
    linkFatura: string | null;
    asaasPaymentId: string | null;
    asaasAssinaturaId: string | null;
    asaasParcelamentoId: string | null;
    parcela: number | null;
    totalParcelas: number | null;
    faturaVistaEm: string | null;
    boletoVistoEm: string | null;
  }[];
}

export type CobrancaFicha = ClienteDetalhe["cobrancas"][number];

/** Resposta ao criar cobrança avulsa/parcelada. */
export interface CobrancaCriada {
  parcelamentoId: string | null;
  parcelas: number;
  total: number;
  cobrancas: { id: string; linkPagamento: string | null; vencimento: string; valor: number; parcela: number | null }[];
}

export interface Cobranca {
  id: string;
  cliente: string;
  clienteId: string;
  valor: number;
  metodo: Metodo;
  status: StatusCobranca;
  vencimento: string;
  pagaEm: string | null;
  linkFatura: string | null;
  faturaVistaEm: string | null;
  boletoVistoEm: string | null;
}

/** Metadados de uma página de resultados. */
export interface Pagina {
  pagina: number;
  porPagina: number;
  total: number;
  totalPaginas: number;
}

export interface CobrancasResposta extends Pagina {
  resumo: {
    recebido: number; qtdPagas: number;
    pendente: number; qtdPendentes: number;
    total: number; qtdTotal: number;
    porMetodo: Record<Metodo, number>;
  };
  cobrancas: Cobranca[];
}


export interface Produto { id: string; nome: string; slug: string }

export interface Plano {
  id: string;
  nome: string;
  descricao: string | null;
  valor: number;
  periodicidade: Periodicidade;
  ativo: boolean;
  produtoId: string;
  produto: Produto;
  _count: { clientes: number };
}

export type Perfil = "ADMIN" | "OPERADOR";

export interface UsuarioLogado { id: string; nome: string; email: string; perfil: Perfil; trocarSenha: boolean }

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  ativo: boolean;
  trocarSenha: boolean;
  ultimoLoginEm: string | null;
  bloqueadoAte: string | null;
}


// ---------- Leitura direta da conta Asaas (somente leitura) ----------
export interface AsaasClienteLista {
  id: string;
  nome: string;
  email: string | null;
  cpfCnpj: string | null;
  celular: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  removido: boolean;
  criadoEm: string | null;
  clienteCrmId: string | null;
}

export interface AsaasClientesResposta {
  pagina: number;
  porPagina: number;
  total: number;
  temMais: boolean;
  clientes: AsaasClienteLista[];
}

export interface AsaasClienteDetalhe extends AsaasClienteLista {
  tipoPessoa: "FISICA" | "JURIDICA" | null;
  cep: string | null;
  endereco: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  observacoes: string | null;
  referenciaExterna: string | null;
  notificacoesDesativadas: boolean;
}

/** Um aviso automático do Asaas para o cliente. */
export interface NotificacaoAsaas {
  id: string;
  evento: string;
  ordem: number;
  ativo: boolean;
  dias: number;
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
  voz: boolean;
  /** canais que o Asaas oferece neste aviso (ausente em padrões antigos = todos) */
  canais?: { whatsapp: boolean; voz: boolean };
}

export interface NotificacoesCliente {
  /** chave geral do cadastro no Asaas */
  ativas: boolean;
  notificacoes: NotificacaoAsaas[];
}

export interface PadraoNotificacoes {
  regras: Omit<NotificacaoAsaas, "id">[] | null;
  aplicarNovos: boolean;
  modelo: string | null;
  usuario: string | null;
  atualizadoEm: string | null;
  aplicacao: {
    situacao: "EXECUTANDO" | "CONCLUIDA" | "FALHOU";
    total: number;
    feitos: number;
    alterados: number;
    falhas: number;
    iniciadaEm: string;
    concluidaEm: string | null;
    erro: string | null;
  } | null;
}

// ---------- Faturamento ----------
export type GrupoTaxa = "COBRANCA" | "NOTIFICACAO" | "OUTRAS";

export interface Faturamento {
  periodo: { de: string; ate: string };
  periodoAnterior: { de: string; ate: string };
  kpis: {
    bruto: number;
    qtdPagas: number;
    taxas: number;
    taxasPercentual: number | null;
    liquido: number;
    despesas: number;
    resultado: number;
    ticketMedio: number;
    aReceber: number;
    qtdAReceber: number;
    vencido: number;
    qtdVencido: number;
    inadimplencia: number | null;
    mrr: number;
    variacao: Record<"bruto" | "taxas" | "liquido" | "despesas" | "resultado", number | null>;
  };
  serie: { mes: string; bruto: number; taxas: number; despesas: number; liquido: number; resultado: number }[];
  porMetodo: { metodo: Metodo; valor: number; qtd: number }[];
  taxasPorGrupo: { grupo: GrupoTaxa; valor: number }[];
  taxasPorTipo: { tipo: string; grupo: GrupoTaxa; valor: number }[];
  despesasPorCategoria: { categoria: string; valor: number }[];
  /** em atraso por tempo de atraso, só clientes ativos */
  vencidoPorIdade: { faixa: string; valor: number; qtd: number }[];
  /** em atraso de clientes cancelados ou removidos (fora dos indicadores) */
  vencidoClientesSaidos: { valor: number; qtd: number };
  extratoImportado: boolean;
  importacao: ImportacaoExtrato | null;
}

export interface Despesa {
  id: string;
  descricao: string;
  categoria: string;
  valor: number;
  data: string;
  observacao: string | null;
  recorrencia: string | null;
  usuario: string | null;
}

export interface LancamentoExtrato {
  id: string;
  data: string;
  tipo: string;
  grupo: GrupoTaxa | null;
  valor: number;
  descricao: string | null;
  cliente: string | null;
  clienteId: string | null;
}

/** Importação do extrato do Asaas (roda em segundo plano). */
export interface ImportacaoExtrato {
  situacao: "EXECUTANDO" | "CONCLUIDA" | "FALHOU";
  inicio: string;
  fim: string;
  total: number | null;
  lidos: number;
  novos: number;
  iniciadaEm: string;
  concluidaEm: string | null;
  erro: string | null;
}
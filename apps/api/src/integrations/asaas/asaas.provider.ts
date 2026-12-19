import { timingSafeEqual } from "node:crypto";
import { IntegracaoError } from "../types.js";
import type {
  ClienteExterno,
  CobrancaExterna,
  DadosClienteExterno,
  EventoPagamento,
  MetodoPagamento,
  NovaCobrancaExterna,
  PaymentProvider,
} from "../types.js";

// Docs: https://docs.asaas.com — autenticação pelo header `access_token`,
// webhooks trazem o authToken no header `asaas-access-token`.
const BASE_URL = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  production: "https://api.asaas.com/v3",
} as const;

type AsaasPayment = {
  id: string;
  customer: string;
  value: number;
  billingType: "BOLETO" | "CREDIT_CARD" | "PIX" | "UNDEFINED";
  status: string;
  dueDate: string;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  confirmedDate?: string | null;
  externalReference?: string | null;
  description?: string | null;
  invoiceUrl?: string | null;
  subscription?: string | null;
  installment?: string | null;
  installmentNumber?: number | null;
};

type AsaasCustomer = {
  id: string;
  name: string;
  email?: string | null;
  cpfCnpj?: string | null;
  cityName?: string | null;
  state?: string | null;
  deleted?: boolean;
};

/** Assinatura (recorrência) como o Asaas devolve. */
export type AsaasSubscription = {
  id: string;
  customer: string;
  billingType: AsaasPayment["billingType"];
  cycle: string;
  value: number;
  nextDueDate?: string | null;
  endDate?: string | null;
  description?: string | null;
  status: "ACTIVE" | "INACTIVE" | "EXPIRED" | string;
  deleted?: boolean;
  dateCreated?: string | null;
  externalReference?: string | null;
};

/** Multa (%), juros (% ao mês) e desconto aceitos pelo Asaas em assinaturas e cobranças. */
export type EncargosAsaas = {
  fine?: { value: number; type: "PERCENTAGE" };
  interest?: { value: number };
  discount?: { value: number; dueDateLimitDays: number; type: "PERCENTAGE" };
};

export type CorpoAssinaturaAsaas = EncargosAsaas & {
  customer: string;
  billingType: AsaasPayment["billingType"];
  value: number;
  nextDueDate: string;
  cycle: string;
  description?: string;
  endDate?: string | null;
  maxPayments?: number;
  externalReference?: string;
};

export type CorpoCobrancaAsaas = EncargosAsaas & {
  billingType: AsaasPayment["billingType"];
  value?: number;
  dueDate: string;
  description?: string;
  externalReference?: string;
};

/** Configuração de um aviso automático que o Asaas manda ao cliente. */
export type AsaasNotificacao = {
  id: string;
  customer: string;
  enabled: boolean;
  event: "PAYMENT_CREATED" | "PAYMENT_UPDATED" | "PAYMENT_RECEIVED" | "PAYMENT_OVERDUE" | "PAYMENT_DUEDATE_WARNING" | "SEND_LINHA_DIGITAVEL" | string;
  scheduleOffset: number;
  emailEnabledForProvider: boolean;
  smsEnabledForProvider: boolean;
  emailEnabledForCustomer: boolean;
  smsEnabledForCustomer: boolean;
  phoneCallEnabledForCustomer: boolean;
  whatsappEnabledForCustomer: boolean;
  deleted?: boolean;
};

export type AlteracaoNotificacao = Partial<
  Pick<
    AsaasNotificacao,
    "enabled" | "scheduleOffset" | "emailEnabledForCustomer" | "smsEnabledForCustomer" | "phoneCallEnabledForCustomer" | "whatsappEnabledForCustomer"
  >
> & { id: string };

/** Cadastro como o Asaas devolve (usado na tela somente leitura). */
export type AsaasCustomerCompleto = AsaasCustomer & {
  dateCreated?: string;
  phone?: string | null;
  mobilePhone?: string | null;
  address?: string | null;
  addressNumber?: string | null;
  complement?: string | null;
  province?: string | null;
  postalCode?: string | null;
  personType?: "FISICA" | "JURIDICA" | null;
  externalReference?: string | null;
  notificationDisabled?: boolean;
  observations?: string | null;
};

const clienteNormalizado = (c: AsaasCustomer): ClienteExterno => ({
  id: c.id,
  nome: c.name,
  email: c.email ?? null,
  cpfCnpj: c.cpfCnpj ?? null,
  cidade: c.cityName ?? null,
  uf: c.state ?? null,
  removido: !!c.deleted,
});

/** Campos do nosso cliente → corpo esperado pelo Asaas */
const corpoCliente = (d: DadosClienteExterno) => ({
  name: d.nome,
  email: d.email,
  cpfCnpj: d.cpfCnpj,
  phone: d.telefone || undefined,
  mobilePhone: d.celular || undefined,
  postalCode: d.cep || undefined,
  address: d.endereco || undefined,
  addressNumber: d.numero || undefined,
  complement: d.complemento || undefined,
  province: d.bairro || undefined,
  observations: d.observacoes || undefined,
  // só envia quando informado: vazio mantém o grupo que já está no Asaas
  groupName: d.grupo || undefined,
  externalReference: d.referenciaInterna,
});

/** "2026-11-26 14:05:12" (horário de Brasília, como o Asaas manda) → ISO. */
export function dataHoraAsaas(v: string | null | undefined) {
  if (!v) return null;
  const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v.replace(" ", "T")}-03:00`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const METODO_PARA_ASAAS: Record<MetodoPagamento, AsaasPayment["billingType"]> = {
  PIX: "PIX",
  CARTAO_CREDITO: "CREDIT_CARD",
  BOLETO: "BOLETO",
  INDEFINIDO: "UNDEFINED",
};

export function metodoDoAsaas(t: AsaasPayment["billingType"]): MetodoPagamento {
  if (t === "CREDIT_CARD") return "CARTAO_CREDITO";
  if (t === "BOLETO") return "BOLETO";
  if (t === "PIX") return "PIX";
  return "INDEFINIDO";
}

function statusDoAsaas(s: string): CobrancaExterna["status"] {
  switch (s) {
    case "RECEIVED":
    case "CONFIRMED":
    case "RECEIVED_IN_CASH":
      return "PAGA";
    case "OVERDUE":
      return "VENCIDA";
    case "REFUNDED":
    case "REFUND_REQUESTED":
    case "REFUND_IN_PROGRESS":
    case "CHARGEBACK_REQUESTED":
    case "CHARGEBACK_DISPUTE":
      return "ESTORNADA";
    case "DELETED":
      return "CANCELADA";
    default:
      return "PENDENTE";
  }
}

function normalizar(p: AsaasPayment): CobrancaExterna {
  return {
    id: p.id,
    clienteExternoId: p.customer,
    valor: Number(p.value),
    status: statusDoAsaas(p.status),
    metodo: metodoDoAsaas(p.billingType),
    vencimento: p.dueDate,
    pagaEm: p.clientPaymentDate ?? p.paymentDate ?? p.confirmedDate ?? null,
    referenciaInterna: p.externalReference ?? null,
    descricao: p.description ?? null,
    linkFatura: p.invoiceUrl ?? null,
    assinaturaId: p.subscription ?? null,
    parcelamentoId: p.installment ?? null,
    parcela: p.installmentNumber ?? null,
  };
}

export class AsaasProvider implements PaymentProvider {
  readonly nome = "asaas";
  private baseUrl: string;

  constructor(
    private apiKey: string,
    ambiente: "sandbox" | "production",
    private webhookToken: string,
    /** false = clientes criados pelo CRM nascem com notificações desligadas */
    private notificacoes = true,
  ) {
    this.baseUrl = BASE_URL[ambiente];
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.apiKey) throw new IntegracaoError("asaas", "ASAAS_API_KEY não configurada em apps/api/.env.asaas", 0);
    let res: Response | undefined;
    // até 4 tentativas quando o Asaas pede para esperar (429) ou oscila (5xx)
    for (let tentativa = 1; ; tentativa++) {
      try {
        res = await fetch(`${this.baseUrl}${path}`, {
          ...init,
          signal: AbortSignal.timeout(20_000),
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "CRM-Asaas/1.0 (Node.js)",
            access_token: this.apiKey,
            ...(init.headers ?? {}),
          },
        });
      } catch {
        if (tentativa < 3 && (init.method ?? "GET") === "GET") {
          await esperar(1000 * tentativa);
          continue;
        }
        throw new IntegracaoError("asaas", `Não foi possível conectar ao Asaas (${this.baseUrl}). Verifique a internet e tente de novo.`, 0);
      }
      const repetir = res.status === 429 || (res.status >= 500 && (init.method ?? "GET") === "GET");
      if (!repetir || tentativa >= 4) break;
      const retryAfter = Number(res.headers.get("retry-after"));
      await esperar(retryAfter > 0 ? retryAfter * 1000 : 1500 * tentativa);
    }
    const body = await res!.json().catch(() => ({}));
    if (!res!.ok) {
      const msg = (body as { errors?: { description: string }[] }).errors?.map((e) => e.description).join("; ");
      throw new IntegracaoError("asaas", msg || `Erro ${res!.status} no Asaas`, res!.status);
    }
    return body as T;
  }

  // ---------- Clientes ----------
  async criarCliente(d: DadosClienteExterno) {
    const corpo = { ...corpoCliente(d), ...(this.notificacoes ? {} : { notificationDisabled: true }) };
    const c = await this.request<AsaasCustomer>("/customers", { method: "POST", body: JSON.stringify(corpo) });
    return clienteNormalizado(c);
  }

  async atualizarCliente(id: string, d: DadosClienteExterno) {
    const c = await this.request<AsaasCustomer>(`/customers/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(corpoCliente(d)),
    });
    return clienteNormalizado(c);
  }

  /** Atualiza só as observações do cliente no Asaas (ex.: anotação de cancelamento/reativação). */
  async anotarCliente(id: string, observacoes: string) {
    await this.request<AsaasCustomer>(`/customers/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ observations: observacoes }),
    });
  }

  async buscarCliente(id: string) {
    return clienteNormalizado(await this.request<AsaasCustomer>(`/customers/${encodeURIComponent(id)}`));
  }

  /** Atenção: no Asaas, remove também as assinaturas e cobranças pendentes/vencidas do cliente. */
  async removerCliente(id: string) {
    await this.request(`/customers/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async restaurarCliente(id: string) {
    const c = await this.request<AsaasCustomer>(`/customers/${encodeURIComponent(id)}/restore`, { method: "POST" });
    return clienteNormalizado(c);
  }

  /** Somente leitura: lista clientes direto do Asaas (paginado, máx. 100 por página). */
  async listarClientesAsaas(f: { offset: number; limit: number; name?: string; email?: string; cpfCnpj?: string }) {
    const qs = new URLSearchParams({ offset: String(f.offset), limit: String(Math.min(f.limit, 100)) });
    if (f.name) qs.set("name", f.name);
    if (f.email) qs.set("email", f.email);
    if (f.cpfCnpj) qs.set("cpfCnpj", f.cpfCnpj);
    return this.request<{ hasMore: boolean; totalCount: number; limit: number; offset: number; data: AsaasCustomerCompleto[] }>(
      `/customers?${qs}`,
    );
  }

  /** Somente leitura: cadastro completo de um cliente no Asaas. */
  async buscarClienteAsaas(id: string) {
    return this.request<AsaasCustomerCompleto>(`/customers/${encodeURIComponent(id)}`);
  }

  // ---------- Extrato ----------
  /** Uma página do extrato da conta (máx. 100), entre duas datas (YYYY-MM-DD). */
  async extratoPagina(f: { inicio: string; fim: string; offset: number }) {
    const qs = new URLSearchParams({ startDate: f.inicio, finishDate: f.fim, offset: String(f.offset), limit: "100", order: "asc" });
    return this.request<{
      hasMore: boolean;
      totalCount: number;
      data: { id: string; value: number; type: string; date: string; description?: string | null; paymentId?: string | null }[];
    }>(`/financialTransactions?${qs}`);
  }

  // ---------- Notificações (avisos automáticos do Asaas ao cliente) ----------
  async notificacoesDoCliente(customerId: string) {
    const r = await this.request<{ data: AsaasNotificacao[] }>(`/customers/${encodeURIComponent(customerId)}/notifications?limit=100`);
    return r.data.filter((n) => !n.deleted);
  }

  /** Altera várias notificações de um cliente de uma vez (só as listadas). */
  async atualizarNotificacoes(customerId: string, notificacoes: AlteracaoNotificacao[]) {
    if (!notificacoes.length) return [];
    const r = await this.request<{ notifications?: AsaasNotificacao[] }>("/notifications/batch", {
      method: "PUT",
      body: JSON.stringify({ customer: customerId, notifications: notificacoes }),
    });
    return r.notifications ?? [];
  }

  /** Liga/desliga todos os avisos do Asaas para o cliente (chave geral do cadastro). */
  async definirNotificacoesDesativadas(customerId: string, desativadas: boolean) {
    await this.request(`/customers/${encodeURIComponent(customerId)}`, {
      method: "PUT",
      body: JSON.stringify({ notificationDisabled: desativadas }),
    });
  }

  // ---------- Assinaturas ----------
  /** Uma página de assinaturas (máx. 100). */
  async listarAssinaturasPagina({ offset = 0, limit = 100 } = {}) {
    const r = await this.request<{ data: AsaasSubscription[]; hasMore: boolean; totalCount: number }>(
      `/subscriptions?offset=${offset}&limit=${Math.min(limit, 100)}`,
    );
    return { dados: r.data, temMais: r.hasMore, total: r.totalCount };
  }

  async buscarAssinatura(id: string) {
    return this.request<AsaasSubscription>(`/subscriptions/${encodeURIComponent(id)}`);
  }

  /** Cria a assinatura. No cartão sem dados do cartão, o cliente paga pelo link da fatura. */
  async criarAssinatura(corpo: CorpoAssinaturaAsaas) {
    return this.request<AsaasSubscription>("/subscriptions", { method: "POST", body: JSON.stringify(corpo) });
  }

  /** Altera a assinatura. updatePendingPayments=true aplica valor/forma às cobranças em aberto. */
  async atualizarAssinatura(id: string, corpo: Partial<CorpoAssinaturaAsaas> & { status?: "ACTIVE" | "INACTIVE"; updatePendingPayments?: boolean }) {
    return this.request<AsaasSubscription>(`/subscriptions/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(corpo) });
  }

  /** Remove a assinatura. O Asaas remove junto as cobranças pendentes/vencidas dela. */
  async removerAssinatura(id: string) {
    await this.request(`/subscriptions/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  /** Cobranças já geradas por uma assinatura (a 1ª é criada na hora junto com a assinatura). */
  async cobrancasDaAssinatura(id: string) {
    const r = await this.request<{ data: AsaasPayment[] }>(`/subscriptions/${encodeURIComponent(id)}/payments?limit=100`);
    return r.data.map(normalizar);
  }

  // ---------- Cobranças ----------
  async criarCobranca(d: NovaCobrancaExterna) {
    const p = await this.request<AsaasPayment>("/payments", {
      method: "POST",
      body: JSON.stringify({
        customer: d.clienteExternoId,
        billingType: METODO_PARA_ASAAS[d.metodo],
        value: d.valor,
        dueDate: d.vencimento,
        description: d.descricao,
        externalReference: d.referenciaInterna,
      }),
    });
    return normalizar(p);
  }

  /**
   * Cria cobrança avulsa. Com parcelas (2+), o Asaas cria o parcelamento e devolve a 1ª parcela
   * (campo "installment" = id do parcelamento).
   */
  async criarCobrancaAvulsa(
    corpo: CorpoCobrancaAsaas & { customer: string; installmentCount?: number; installmentValue?: number; totalValue?: number },
  ) {
    return normalizar(await this.request<AsaasPayment>("/payments", { method: "POST", body: JSON.stringify(corpo) }));
  }

  /** Altera cobrança pendente/vencida (valor, vencimento, forma, descrição, encargos). */
  async atualizarCobranca(id: string, corpo: CorpoCobrancaAsaas & { value: number }) {
    return normalizar(
      await this.request<AsaasPayment>(`/payments/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(corpo) }),
    );
  }

  /** Remove cobrança pendente/vencida. */
  async removerCobranca(id: string) {
    await this.request(`/payments/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  /** Estorno total de cobrança paga (cartão ou Pix). */
  async estornarCobranca(id: string, motivo?: string) {
    return normalizar(
      await this.request<AsaasPayment>(`/payments/${encodeURIComponent(id)}/refund`, {
        method: "POST",
        body: JSON.stringify(motivo ? { description: motivo } : {}),
      }),
    );
  }

  /** Parcelas de um parcelamento (ins_...). */
  async cobrancasDoParcelamento(id: string) {
    const r = await this.request<{ data: AsaasPayment[] }>(`/installments/${encodeURIComponent(id)}/payments?limit=100`);
    return r.data.map(normalizar);
  }

  /** Remove o parcelamento: o Asaas apaga as parcelas ainda não pagas. */
  async removerParcelamento(id: string) {
    await this.request(`/installments/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  /** Quando o cliente abriu a fatura e o boleto (null = ainda não abriu). */
  async visualizacoes(id: string) {
    const r = await this.request<{ invoiceViewedDate?: string | null; boletoViewedDate?: string | null }>(
      `/payments/${encodeURIComponent(id)}/viewingInfo`,
    );
    return { fatura: dataHoraAsaas(r.invoiceViewedDate), boleto: dataHoraAsaas(r.boletoViewedDate) };
  }

  async buscarCobranca(id: string) {
    return normalizar(await this.request<AsaasPayment>(`/payments/${encodeURIComponent(id)}`));
  }

  async listarCobrancas({ offset = 0, limit = 100 } = {}) {
    return (await this.listarCobrancasPagina({ offset, limit })).dados;
  }

  /** Uma página de cobranças (máx. 100), com indicação se há mais. */
  async listarCobrancasPagina({ offset = 0, limit = 100 } = {}) {
    const r = await this.request<{ data: AsaasPayment[]; hasMore: boolean; totalCount: number }>(
      `/payments?offset=${offset}&limit=${Math.min(limit, 100)}`,
    );
    return { dados: r.data.map(normalizar), temMais: r.hasMore, total: r.totalCount };
  }

  validarWebhook(headers: Record<string, string | string[] | undefined>) {
    if (!this.webhookToken) return false;
    const recebido = headers["asaas-access-token"];
    if (typeof recebido !== "string") return false;
    const a = Buffer.from(recebido);
    const b = Buffer.from(this.webhookToken);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  interpretarWebhook(body: unknown) {
    const b = body as { id?: string; event?: string; dateCreated?: string; payment?: AsaasPayment; subscription?: AsaasSubscription };
    const eventoOriginal = b.event ?? "DESCONHECIDO";
    const externoId = b.id ?? null;

    // assinatura criada/alterada/inativada/removida (inclusive direto no painel do Asaas)
    if (eventoOriginal.startsWith("SUBSCRIPTION_") && b.subscription?.id && b.subscription.customer) {
      const evento: EventoPagamento = {
        tipo: "ASSINATURA",
        removida: eventoOriginal === "SUBSCRIPTION_DELETED" || !!b.subscription.deleted,
        assinatura: b.subscription as AsaasSubscription & Record<string, unknown>,
      };
      return { eventoOriginal, externoId, evento };
    }
    if (!b.payment) return { eventoOriginal, externoId, evento: { tipo: "IGNORADO", eventoOriginal } as EventoPagamento };

    const cobranca = normalizar(b.payment);
    let evento: EventoPagamento;
    switch (eventoOriginal) {
      case "PAYMENT_CONFIRMED":
      case "PAYMENT_RECEIVED":
        evento = { tipo: "PAGAMENTO_CONFIRMADO", cobranca };
        break;
      case "PAYMENT_OVERDUE":
        evento = { tipo: "PAGAMENTO_VENCIDO", cobranca };
        break;
      case "PAYMENT_REFUNDED":
      case "PAYMENT_CHARGEBACK_REQUESTED":
        evento = { tipo: "PAGAMENTO_ESTORNADO", cobranca };
        break;
      case "PAYMENT_CREATED":
        evento = { tipo: "PAGAMENTO_CRIADO", cobranca };
        break;
      case "PAYMENT_UPDATED":
      case "PAYMENT_RESTORED":
      case "PAYMENT_RECEIVED_IN_CASH_UNDONE":
      case "PAYMENT_REFUND_IN_PROGRESS":
      case "PAYMENT_AWAITING_RISK_ANALYSIS":
      case "PAYMENT_APPROVED_BY_RISK_ANALYSIS":
      case "PAYMENT_REPROVED_BY_RISK_ANALYSIS":
      case "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED":
        evento = { tipo: "PAGAMENTO_ATUALIZADO", cobranca };
        break;
      case "PAYMENT_DELETED":
        evento = { tipo: "PAGAMENTO_REMOVIDO", cobranca };
        break;
      // cliente abriu a fatura (link) ou o boleto
      case "PAYMENT_CHECKOUT_VIEWED":
      case "PAYMENT_BANK_SLIP_VIEWED":
        evento = {
          tipo: "VISUALIZADA",
          onde: eventoOriginal === "PAYMENT_CHECKOUT_VIEWED" ? "FATURA" : "BOLETO",
          em: dataHoraAsaas(b.dateCreated) ?? new Date().toISOString(),
          cobranca,
        };
        break;
      default:
        evento = { tipo: "IGNORADO", eventoOriginal };
    }
    return { eventoOriginal, externoId, evento };
  }
}

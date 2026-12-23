// Cliente da API da Softruck (https://api.softruck.com/v2).
// Login com usuário/senha → token Bearer (renovado sozinho). Cabeçalho "public-key" em todas as chamadas.
// Limite da Softruck: 50 requisições por minuto. Aqui usamos no máximo 45, para sobrar folga.
//
// DECISÃO DO PROJETO: o CRM NÃO envia comandos aos rastreadores (bloqueio, corte etc.).
// Comandos são feitos só no sistema da Softruck. Não adicione aqui POST /devices/{id}/command.
import { IntegracaoError } from "../types.js";
import { softruckAtivo, softruckConfig } from "./config.js";

export type RecursoSoftruck = "users" | "enterprises" | "vehicles" | "devices" | "chips";

export type ParametrosLista = {
  limit?: number;
  page?: number;
  count?: boolean;
  search?: string;
  filters?: Record<string, unknown>;
  includes?: Record<string, unknown>;
  attributes?: string[];
  sort?: string;
};

type Tokens = { auth: string; refresh: string | null };

const LIMITE_POR_MINUTO = 45;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Procura os tokens na resposta do login (a documentação não mostra o formato exato). */
function acharTokens(json: unknown): Tokens | null {
  const fila: unknown[] = [json];
  let auth: string | null = null;
  let refresh: string | null = null;
  for (let i = 0; i < fila.length && i < 50; i++) {
    const o = fila[i];
    if (!o || typeof o !== "object") continue;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (typeof v === "string") {
        if (!auth && ["auth_token", "access_token", "accessToken", "token", "jwt"].includes(k)) auth = v;
        if (!refresh && ["refresh_token", "refreshToken"].includes(k)) refresh = v;
      } else if (v && typeof v === "object") fila.push(v);
    }
  }
  return auth ? { auth, refresh } : null;
}

/** Mensagem de erro legível a partir da resposta da Softruck. */
function mensagemErro(json: unknown, status: number) {
  const j = (json ?? {}) as Record<string, any>;
  const e = Array.isArray(j.errors) ? j.errors[0] : j.error;
  const msg = (typeof e === "string" ? e : e?.detail ?? e?.title ?? e?.message) ?? j.message ?? j.detail;
  if (typeof msg === "string" && msg.trim()) return msg.trim().slice(0, 300);
  if (status === 401) return "usuário ou senha da integração recusados.";
  if (status === 403) return "o usuário da integração não tem permissão para isso.";
  if (status === 404) return "registro não encontrado.";
  if (status === 429) return "limite de requisições atingido. Tente de novo em 1 minuto.";
  return `erro ${status}.`;
}

/** Parâmetros de listagem → query string (objetos vão como JSON). */
function query(p: ParametrosLista = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || v === null) continue;
    q.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

export class SoftruckClient {
  readonly nome = "softruck";
  private tokens: Tokens | null = null;
  private entrando: Promise<Tokens> | null = null;
  private chamadas: number[] = [];

  get ativo() {
    return softruckAtivo;
  }

  /** Segura a chamada até caber no limite de requisições por minuto. */
  private async aguardarVez() {
    for (;;) {
      const agora = Date.now();
      this.chamadas = this.chamadas.filter((t) => agora - t < 60_000);
      if (this.chamadas.length < LIMITE_POR_MINUTO) {
        this.chamadas.push(agora);
        return;
      }
      await esperar(60_000 - (agora - this.chamadas[0]!) + 100);
    }
  }

  private async http(caminho: string, init: RequestInit, token?: string) {
    await this.aguardarVez();
    try {
      return await fetch(`${softruckConfig.SOFTRUCK_URL}${caminho}`, {
        ...init,
        signal: AbortSignal.timeout(20_000),
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "CRM-Asaas/1.0 (Node.js)",
          ...(softruckConfig.SOFTRUCK_PUBLIC_KEY ? { "public-key": softruckConfig.SOFTRUCK_PUBLIC_KEY } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(init.headers ?? {}),
        },
      });
    } catch {
      throw new IntegracaoError("softruck", "não foi possível conectar à Softruck. Verifique a internet e tente de novo.", 0);
    }
  }

  private async lerJson(res: Response): Promise<unknown> {
    const texto = await res.text();
    if (!texto) return null;
    try {
      return JSON.parse(texto);
    } catch {
      return { message: texto.slice(0, 200) };
    }
  }

  private async entrar(): Promise<Tokens> {
    if (!softruckAtivo) throw new IntegracaoError("softruck", "integração desligada: preencha SOFTRUCK_USUARIO e SOFTRUCK_SENHA em apps/api/.env.softruck", 0);
    const u = softruckConfig.SOFTRUCK_USUARIO;
    const corpo = { [u.includes("@") ? "email" : "username"]: u, password: softruckConfig.SOFTRUCK_SENHA };
    const res = await this.http("/v2/auth/login", { method: "POST", body: JSON.stringify(corpo) });
    const json = await this.lerJson(res);
    if (!res.ok) throw new IntegracaoError("softruck", `login: ${mensagemErro(json, res.status)}`, res.status);
    const t = acharTokens(json);
    if (!t) throw new IntegracaoError("softruck", "login aceito, mas a resposta não trouxe o token. Avise o desenvolvedor.", 502);
    return t;
  }

  private async renovar(): Promise<Tokens | null> {
    if (!this.tokens?.refresh) return null;
    const res = await this.http("/v2/auth/refresh-token", {
      method: "POST",
      body: JSON.stringify({ auth_token: this.tokens.auth, refresh_token: this.tokens.refresh }),
    });
    if (!res.ok) return null;
    return acharTokens(await this.lerJson(res));
  }

  /** Token válido (faz login uma vez só, mesmo com várias chamadas ao mesmo tempo). */
  private async token(forcar = false): Promise<string> {
    if (this.tokens && !forcar) return this.tokens.auth;
    if (!this.entrando) {
      this.entrando = (async () => (forcar ? await this.renovar() : null) ?? (await this.entrar()))().finally(() => {
        this.entrando = null;
      });
    }
    this.tokens = await this.entrando;
    return this.tokens.auth;
  }

  private async request<T>(metodo: "GET" | "POST" | "PATCH" | "DELETE", caminho: string, corpo?: unknown): Promise<T> {
    let renovou = false;
    for (let tentativa = 1; ; tentativa++) {
      const res = await this.http(caminho, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) }, await this.token());
      if (res.status === 401 && !renovou) {
        renovou = true;
        await this.token(true);
        continue;
      }
      const repetir = res.status === 429 || (res.status >= 500 && metodo === "GET");
      if (repetir && tentativa < 4) {
        const espera = Number(res.headers.get("retry-after"));
        await esperar(Number.isFinite(espera) && espera > 0 ? Math.min(espera, 60) * 1000 : 5000 * tentativa);
        continue;
      }
      const json = await this.lerJson(res);
      if (!res.ok) throw new IntegracaoError("softruck", mensagemErro(json, res.status), res.status);
      return json as T;
    }
  }

  /** Confere se usuário, senha e public-key funcionam. */
  async testarConexao() {
    await this.token(true);
    return true;
  }

  listar<T = unknown>(recurso: RecursoSoftruck, p: ParametrosLista = {}) {
    return this.request<T>("GET", `/v2/${recurso}/${query({ limit: 15, page: 1, count: true, ...p })}`);
  }

  obter<T = unknown>(recurso: RecursoSoftruck, id: string) {
    return this.request<T>("GET", `/v2/${recurso}/${encodeURIComponent(id)}`);
  }

  /** Ligações de um veículo com dispositivos (rastreadores) ou usuários. */
  associacoesVeiculo<T = unknown>(veiculoId: string, tipo: "devices" | "users") {
    return this.request<T>("GET", `/v2/vehicles/${encodeURIComponent(veiculoId)}/associations/${tipo}`);
  }

  /**
   * Ativa ou inativa o ACESSO AO APP de um usuário (só o login; o rastreamento continua).
   * Única escrita que o CRM faz na Softruck. Sempre manual, com confirmação na tela.
   * Empresas NÃO são inativadas por aqui: isso pode afetar veículos e rastreamento.
   */
  alterarAcessoUsuario(usuarioId: string, situacao: "active" | "inactive") {
    return this.request<unknown>("PATCH", `/v2/users/${encodeURIComponent(usuarioId)}/status/${situacao}`);
  }

  /** Perfis de usuário da conta (ex.: cliente final, administrador). */
  perfis<T = unknown>() {
    return this.request<T>("GET", "/v2/users/roles");
  }
}

export const softruck = new SoftruckClient();
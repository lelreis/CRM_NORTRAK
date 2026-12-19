import { AsaasProvider } from "./asaas/asaas.provider.js";
import { asaasConfig } from "./asaas/config.js";
import type { PaymentProvider } from "./types.js";

// Registro de integrações. Cada uma lê o próprio .env.<nome>.
// Para adicionar outra API: veja "Adicionando outra API" no README.
const providers: Record<string, PaymentProvider> = {
  asaas: new AsaasProvider(
    asaasConfig.ASAAS_API_KEY,
    asaasConfig.ASAAS_ENV,
    asaasConfig.ASAAS_WEBHOOK_TOKEN,
    asaasConfig.ASAAS_NOTIFICACOES,
  ),
};

export function getProvider(nome: string): PaymentProvider {
  const p = providers[nome];
  if (!p) throw new Error(`Integração desconhecida: ${nome}`);
  return p;
}

export const pagamentos = providers.asaas!;

/** Cliente Asaas com recursos específicos dele (ex.: leitura direta da conta). */
export const asaas = providers.asaas as AsaasProvider;

/** Resumo para o log de inicialização (sem expor chaves). */
export function statusIntegracoes() {
  return {
    asaas: {
      arquivo: asaasConfig.encontrado ? asaasConfig.arquivo : `${asaasConfig.arquivo} (não encontrado)`,
      ambiente: asaasConfig.ASAAS_ENV,
      chave: asaasConfig.ASAAS_API_KEY ? "configurada" : "vazia",
      webhook: asaasConfig.ASAAS_WEBHOOK_TOKEN ? "configurado" : "vazio",
      notificacoesNovosClientes: asaasConfig.ASAAS_NOTIFICACOES ? "ligadas" : "desligadas",
      sincronizacaoDiaria: asaasConfig.ASAAS_SINCRONIZACAO_HORA === null ? "desligada" : `${asaasConfig.ASAAS_SINCRONIZACAO_HORA}h`,
    },
  };
}

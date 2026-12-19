import { z } from "zod";
import { carregarConfigIntegracao } from "../config.js";

// Lido de apps/api/.env.asaas (modelo em .env.asaas.example)
export const asaasConfig = carregarConfigIntegracao(
  "asaas",
  z
    .object({
      ASAAS_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
      ASAAS_API_KEY: z.string().trim().default(""),
      ASAAS_WEBHOOK_TOKEN: z.string().trim().default(""),
      // false = clientes criados pelo CRM nascem com as notificações do Asaas desligadas (e-mail/SMS)
      ASAAS_NOTIFICACOES: z
        .string()
        .trim()
        .default("true")
        .transform((v) => !["false", "nao", "não", "0", "off", "desligado"].includes(v.toLowerCase())),
      // hora (0 a 23, horário de Brasília) da sincronização automática diária; "desligado" para não rodar
      ASAAS_SINCRONIZACAO_HORA: z
        .string()
        .trim()
        .default("3")
        .transform((v, ctx) => {
          if (["", "desligado", "off", "false"].includes(v.toLowerCase())) return null;
          const h = Number(v);
          if (!Number.isInteger(h) || h < 0 || h > 23) {
            ctx.addIssue({ code: "custom", message: 'Use uma hora de 0 a 23 ou "desligado"' });
            return null;
          }
          return h;
        }),
    })
    .superRefine((c, ctx) => {
      // Bloqueia só o erro claro: chave de produção no sandbox (ou o contrário).
      // Chaves em formato antigo (sem "hmlg"/"prod" no prefixo) são aceitas;
      // se forem do ambiente errado, o próprio Asaas responde 401.
      const k = c.ASAAS_API_KEY;
      if (k) {
        if (!k.startsWith("$aact_")) {
          ctx.addIssue({
            code: "custom",
            path: ["ASAAS_API_KEY"],
            message: 'A chave do Asaas começa com "$aact_". Confira se foi copiada inteira, sem espaços ou aspas a mais.',
          });
        } else if (c.ASAAS_ENV === "sandbox" && k.startsWith("$aact_prod_")) {
          ctx.addIssue({ code: "custom", path: ["ASAAS_API_KEY"], message: "Esta é uma chave de PRODUÇÃO, mas ASAAS_ENV=sandbox." });
        } else if (c.ASAAS_ENV === "production" && k.startsWith("$aact_hmlg_")) {
          ctx.addIssue({ code: "custom", path: ["ASAAS_API_KEY"], message: "Esta é uma chave de SANDBOX, mas ASAAS_ENV=production." });
        }
      }
      if (c.ASAAS_WEBHOOK_TOKEN && (c.ASAAS_WEBHOOK_TOKEN.length < 32 || c.ASAAS_WEBHOOK_TOKEN.length > 255)) {
        ctx.addIssue({ code: "custom", path: ["ASAAS_WEBHOOK_TOKEN"], message: "O token deve ter de 32 a 255 caracteres" });
      }
    }),
);

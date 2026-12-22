import { z } from "zod";
import { carregarConfigIntegracao } from "../config.js";

// Lido de apps/api/.env.softruck (modelo em .env.softruck.example).
// Sem usuário e senha, a integração fica desligada.
export const softruckConfig = carregarConfigIntegracao(
  "softruck",
  z.object({
    SOFTRUCK_USUARIO: z.string().trim().default(""),
    SOFTRUCK_SENHA: z.string().default(""),
    SOFTRUCK_PUBLIC_KEY: z.string().trim().default(""),
    SOFTRUCK_URL: z
      .string()
      .trim()
      .default("https://api.softruck.com")
      .refine((v) => /^https:\/\/[^\s/]+/.test(v), "Use um endereço https://")
      .transform((v) => v.replace(/\/+$/, "")),
  }),
);

export const softruckAtivo = !!(softruckConfig.SOFTRUCK_USUARIO && softruckConfig.SOFTRUCK_SENHA);
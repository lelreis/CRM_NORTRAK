// Listas do cadastro de cliente. Vêm de empresa/empresa.json (cada empresa tem as suas).
import { EMPRESA } from "./empresa.js";

/** De onde veio o cliente (marketing). */
export const ORIGENS = EMPRESA.origens as [string, ...string[]];

/** Motivo do cancelamento do plano (cliente continua no Asaas, sem cobranças). */
export const MOTIVOS_CANCELAMENTO = EMPRESA.motivosCancelamento as [string, ...string[]];

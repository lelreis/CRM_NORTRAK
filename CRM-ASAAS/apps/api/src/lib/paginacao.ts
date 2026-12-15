import { z } from "zod";

/** Parâmetros de paginação aceitos nas listagens: ?pagina=1&porPagina=25 (máx. 100). */
export const paginacaoQuery = {
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(25),
};

/** Converte para skip/take do Prisma. */
export const skipTake = (pagina: number, porPagina: number) => ({ skip: (pagina - 1) * porPagina, take: porPagina });

/** Metadados devolvidos junto com cada página. */
export const metaPagina = (pagina: number, porPagina: number, total: number) => ({
  pagina,
  porPagina,
  total,
  totalPaginas: Math.max(1, Math.ceil(total / porPagina)),
});

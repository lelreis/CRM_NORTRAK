import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { auditar } from "../lib/auditoria.js";
import { metaPagina, paginacaoQuery, skipTake } from "../lib/paginacao.js";
import { cpfCnpjValido, soDigitos, telefoneValido } from "../lib/documento.js";
import { somenteAdmin } from "../auth/plugin.js";
import { pagamentos } from "../integrations/index.js";
import type { DadosClienteExterno } from "../integrations/types.js";
import { aplicarPadraoEmClienteNovo } from "../services/notificacoes.js";
import { asaasConfig } from "../integrations/asaas/config.js";
import { MOTIVOS_CANCELAMENTO, ORIGENS } from "../lib/opcoes-cliente.js";
import { cancelarCliente, previaCancelamento } from "../services/cancelamento.js";
import { anotar } from "../services/reativacao.js";

// ---------- Validação ----------

/** Campo opcional: "" ou null viram null. */
const opcional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" || v === undefined ? null : v), schema.nullable()).optional();

const texto = (max: number) => z.string().trim().max(max, `Máximo de ${max} caracteres`);
const digitos = z.string().transform(soDigitos);

const clienteBody = z.object({
  nome: z.string().trim().min(3, "Informe o nome completo").max(120),
  email: z.string().trim().toLowerCase().pipe(z.email("E-mail inválido").max(200)),
  cpfCnpj: digitos.refine(cpfCnpjValido, "CPF ou CNPJ inválido"),
  celular: opcional(digitos.refine(telefoneValido, "Celular inválido (use DDD + número)")),
  telefone: opcional(digitos.refine(telefoneValido, "Telefone inválido (use DDD + número)")),
  cep: opcional(digitos.refine((v) => v.length === 8, "CEP inválido")),
  endereco: opcional(texto(150)),
  numero: opcional(texto(20)),
  complemento: opcional(texto(100)),
  bairro: opcional(texto(100)),
  observacoes: opcional(texto(1000)),
  grupoAsaas: opcional(texto(100)),
  origem: opcional(z.enum(ORIGENS, { error: "Origem inválida" })),
  vendedor: opcional(texto(80)),
});
type ClienteBody = z.infer<typeof clienteBody>;
type CamposCliente = ClienteBody;

const filtro = z.object({
  busca: z.string().trim().optional(),
  status: z.enum(["AGUARDANDO_PAGAMENTO", "ATIVO", "INADIMPLENTE", "CANCELADO"]).optional(),
  removidos: z.enum(["0", "1"]).default("0"),
  origem: z.enum(ORIGENS).optional(),
  cobranca: z.enum(["ASAAS", "EXTERNA"]).optional(),
  ...paginacaoQuery,
});

// o Asaas não tem origem nem vendedor: só os dados de cadastro vão para lá
const paraAsaas = (id: string, { origem: _o, vendedor: _v, ...d }: ClienteBody): DadosClienteExterno => ({
  ...d,
  grupo: d.grupoAsaas,
  referenciaInterna: id,
});

/** Mensagem amigável quando o CPF/CNPJ já está em uso. */
async function conflitoDocumento(cpfCnpj: string, exceto?: string) {
  const outro = await prisma.cliente.findFirst({ where: { cpfCnpj, ...(exceto ? { id: { not: exceto } } : {}) } });
  if (!outro) return null;
  return outro.removidoEm
    ? `Já existe um cliente removido com esse CPF/CNPJ (${outro.nome}). Restaure o cadastro em vez de criar outro.`
    : `Já existe um cliente com esse CPF/CNPJ: ${outro.nome}.`;
}

export async function clienteRoutes(app: FastifyInstance) {
  // ---------- GET lista ----------
  app.get("/clientes", async (req) => {
    const { busca, status, removidos, origem, cobranca, pagina, porPagina } = filtro.parse(req.query);
    const where: Prisma.ClienteWhereInput = { status, origem, cobranca, removidoEm: removidos === "1" ? { not: null } : null };
    if (busca) {
      const dig = soDigitos(busca);
      // No MySQL a comparação já ignora maiúsculas/minúsculas (collation padrão)
      where.OR = [
        { nome: { contains: busca } },
        { email: { contains: busca } },
        ...(dig.length >= 3 ? [{ cpfCnpj: { contains: dig } }] : []),
      ];
    }
    const [lista, total, contagem, qtdRemovidos, porCobranca] = await Promise.all([
      prisma.cliente.findMany({
        where,
        select: {
          id: true, nome: true, email: true, cpfCnpj: true, status: true, cobranca: true,
          asaasCustomerId: true, removidoEm: true, createdAt: true, origem: true, vendedor: true,
          plano: { select: { nome: true, produto: { select: { nome: true } } } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        ...skipTake(pagina, porPagina),
      }),
      prisma.cliente.count({ where }),
      prisma.cliente.groupBy({ by: ["status"], where: { removidoEm: null }, _count: true }),
      prisma.cliente.count({ where: { removidoEm: { not: null } } }),
      prisma.cliente.groupBy({ by: ["cobranca"], where: { removidoEm: null }, _count: true }),
    ]);
    return {
      ...metaPagina(pagina, porPagina, total),
      contagem: Object.fromEntries(contagem.map((c) => [c.status, c._count])),
      removidos: qtdRemovidos,
      cobranca: Object.fromEntries(porCobranca.map((c) => [c.cobranca, c._count])),
      clientes: lista.map((c) => ({
        id: c.id,
        nome: c.nome,
        email: c.email,
        cpfCnpj: c.cpfCnpj,
        status: c.status,
        cobranca: c.cobranca,
        plano: c.plano?.nome ?? null,
        produto: c.plano?.produto.nome ?? null,
        asaasCustomerId: c.asaasCustomerId,
        removidoEm: c.removidoEm,
        origem: c.origem,
        vendedor: c.vendedor,
        clienteDesde: c.createdAt,
      })),
    };
  });

  // Nomes de vendedores já usados (sugestões no cadastro)
  app.get("/clientes/vendedores", async () => {
    const r = await prisma.cliente.findMany({
      where: { vendedor: { not: null } },
      select: { vendedor: true },
      distinct: ["vendedor"],
      orderBy: { vendedor: "asc" },
      take: 200,
    });
    return r.map((x) => x.vendedor!);
  });

  // ---------- GET detalhe ----------
  app.get<{ Params: { id: string } }>("/clientes/:id", async (req, reply) => {
    const c = await prisma.cliente.findUnique({
      where: { id: req.params.id },
      include: {
        plano: { include: { produto: true } },
        cobrancas: { orderBy: { vencimento: "desc" }, take: 24 },
        assinaturas: {
          where: { removida: false },
          include: { plano: { select: { nome: true } } },
          orderBy: [{ situacao: "asc" }, { proximoVencimento: "desc" }],
        },
      },
    });
    if (!c) return reply.code(404).send({ erro: "Cliente não encontrado" });
    // total de parcelas de cada parcelamento (para mostrar "parcela 2 de 6")
    const parcelamentos = [...new Set(c.cobrancas.map((x) => x.asaasParcelamentoId).filter((x): x is string => !!x))];
    const totais = parcelamentos.length
      ? await prisma.cobranca.groupBy({ by: ["asaasParcelamentoId"], where: { asaasParcelamentoId: { in: parcelamentos } }, _count: { _all: true } })
      : [];
    return {
      ...c,
      plano: c.plano ? { ...c.plano, valor: Number(c.plano.valor) } : null,
      cobrancas: c.cobrancas.map((x) => ({
        ...x,
        valor: Number(x.valor),
        totalParcelas: totais.find((t) => t.asaasParcelamentoId === x.asaasParcelamentoId)?._count._all ?? null,
      })),
      assinaturas: c.assinaturas.map((a) => ({
        id: a.id,
        asaasSubscriptionId: a.asaasSubscriptionId,
        descricao: a.descricao,
        plano: a.plano?.nome ?? null,
        planoId: a.planoId,
        valor: Number(a.valor),
        fimEm: a.fimEm,
        ciclo: a.ciclo,
        metodo: a.metodo,
        situacao: a.situacao,
        proximoVencimento: a.proximoVencimento,
      })),
    };
  });

  // ---------- POST criar (Asaas primeiro, depois o banco) ----------
  app.post("/clientes", async (req, reply) => {
    const dados = clienteBody.parse(req.body);
    if (!dados.origem) return reply.code(400).send({ erro: "Informe a origem do cliente." });
    const conflito = await conflitoDocumento(dados.cpfCnpj);
    if (conflito) return reply.code(409).send({ erro: conflito });
    const campos = dados;

    const id = randomUUID();
    const ext = await pagamentos.criarCliente(paraAsaas(id, dados));

    try {
      const cliente = await prisma.cliente.create({
        data: {
          id, ...campos, asaasCustomerId: ext.id, cidade: ext.cidade, uf: ext.uf,
        },
      });
      await auditar(req, "cliente.criar", "Cliente", id, {
        asaasCustomerId: ext.id, origem: campos.origem, vendedor: campos.vendedor,
      });
      // padrão de notificações (Gestão → Notificações). Com ASAAS_NOTIFICACOES=false o cliente nasce com tudo desligado.
      if (asaasConfig.ASAAS_NOTIFICACOES) {
        await aplicarPadraoEmClienteNovo(ext.id).catch((err) => req.log.warn({ err }, "falha ao aplicar padrão de notificações"));
      }
      return reply.code(201).send(cliente);
    } catch (e) {
      // não deixa cliente "órfão" no Asaas se o banco falhar
      req.log.error({ e, asaasId: ext.id }, "falha ao salvar cliente; desfazendo no Asaas");
      await pagamentos.removerCliente(ext.id).catch((err) => req.log.error({ err }, "falha ao desfazer no Asaas"));
      throw e;
    }
  });

  // ---------- PUT editar ----------
  app.put<{ Params: { id: string } }>("/clientes/:id", async (req, reply) => {
    const dados = clienteBody.parse(req.body);
    const atual = await prisma.cliente.findUnique({ where: { id: req.params.id } });
    if (!atual) return reply.code(404).send({ erro: "Cliente não encontrado" });
    if (atual.removidoEm) return reply.code(409).send({ erro: "Cliente removido. Restaure o cadastro antes de editar." });
    const campos = dados;

    const conflito = await conflitoDocumento(dados.cpfCnpj, atual.id);
    if (conflito) return reply.code(409).send({ erro: conflito });

    let cidade = atual.cidade;
    let uf = atual.uf;
    if (atual.asaasCustomerId) {
      const ext = await pagamentos.atualizarCliente(atual.asaasCustomerId, paraAsaas(atual.id, dados));
      cidade = ext.cidade ?? cidade;
      uf = ext.uf ?? uf;
    }

    const cliente = await prisma.cliente.update({ where: { id: atual.id }, data: { ...campos, cidade, uf } });
    const alterados = (Object.keys(campos) as (keyof CamposCliente)[]).filter((k) => (atual[k] ?? null) !== (campos[k] ?? null));
    await auditar(req, "cliente.editar", "Cliente", atual.id, {
      campos: alterados, noAsaas: !!atual.asaasCustomerId,
    });
    return { ...cliente, asaasPendente: !atual.asaasCustomerId };
  });

  // ---------- POST enviar ao Asaas (cliente antigo, criado só no banco) ----------
  app.post<{ Params: { id: string } }>("/clientes/:id/enviar-asaas", async (req, reply) => {
    const c = await prisma.cliente.findUnique({ where: { id: req.params.id } });
    if (!c) return reply.code(404).send({ erro: "Cliente não encontrado" });
    if (c.asaasCustomerId) return reply.code(409).send({ erro: "Este cliente já está no Asaas." });
    if (c.removidoEm) return reply.code(409).send({ erro: "Cliente removido." });
    if (!c.cpfCnpj) return reply.code(400).send({ erro: "Cadastre o CPF/CNPJ antes de enviar ao Asaas." });

    const ext = await pagamentos.criarCliente({ ...c, cpfCnpj: c.cpfCnpj, grupo: c.grupoAsaas, referenciaInterna: c.id });
    const cliente = await prisma.cliente.update({
      where: { id: c.id },
      data: { asaasCustomerId: ext.id, cobranca: "ASAAS", cidade: ext.cidade ?? c.cidade, uf: ext.uf ?? c.uf },
    });
    await auditar(req, "cliente.enviar-asaas", "Cliente", c.id, { asaasCustomerId: ext.id });
    if (asaasConfig.ASAAS_NOTIFICACOES) {
      await aplicarPadraoEmClienteNovo(ext.id).catch((err) => req.log.warn({ err }, "falha ao aplicar padrão de notificações"));
    }
    return cliente;
  });

  // ---------- DELETE remover (somente admin) ----------
  // No Asaas, remover o cliente também remove as assinaturas e cobranças pendentes/vencidas dele.
  app.delete<{ Params: { id: string } }>("/clientes/:id", { preHandler: somenteAdmin }, async (req, reply) => {
    const c = await prisma.cliente.findUnique({ where: { id: req.params.id } });
    if (!c) return reply.code(404).send({ erro: "Cliente não encontrado" });
    if (c.removidoEm) return reply.code(409).send({ erro: "Cliente já está removido." });

    if (c.asaasCustomerId) await pagamentos.removerCliente(c.asaasCustomerId);

    const agora = new Date();
    await prisma.$transaction([
      prisma.cliente.update({
        where: { id: c.id },
        data: { removidoEm: agora, status: "CANCELADO", canceladoEm: c.canceladoEm ?? agora },
      }),
      // cobranças em aberto foram removidas no Asaas
      prisma.cobranca.updateMany({
        where: { clienteId: c.id, status: { in: ["PENDENTE", "VENCIDA"] } },
        data: { status: "CANCELADA" },
      }),
    ]);
    await auditar(req, "cliente.remover", "Cliente", c.id, { asaasCustomerId: c.asaasCustomerId });
    return { ok: true };
  });

  // ---------- Cancelar o plano (somente admin) ----------
  // O cliente continua no CRM e no Asaas, sem assinaturas e sem cobranças em aberto. Volta com uma nova assinatura.
  app.get<{ Params: { id: string } }>("/clientes/:id/cancelamento", { preHandler: somenteAdmin }, async (req) =>
    previaCancelamento(req.params.id),
  );

  app.post<{ Params: { id: string } }>("/clientes/:id/cancelar", { preHandler: somenteAdmin }, async (req) => {
    const d = z
      .object({ motivo: z.enum(MOTIVOS_CANCELAMENTO, "Escolha o motivo do cancelamento"), detalhe: opcional(texto(500)) })
      .refine((x) => x.motivo !== "Outro" || !!x.detalhe, { message: "Descreva o motivo em “Detalhes”.", path: ["detalhe"] })
      .parse(req.body);
    const r = await cancelarCliente(req.params.id, d, req.usuario?.email);
    await auditar(req, "cliente.cancelar", "Cliente", req.params.id, { ...d, ...r });
    return r;
  });

  // ---------- Cliente de cobrança externa: reativar (somente admin) ----------
  // Cliente externo não tem assinatura no Asaas, então o status é manual: volta direto para Ativo.
  app.post<{ Params: { id: string } }>("/clientes/:id/reativar-externo", { preHandler: somenteAdmin }, async (req, reply) => {
    const c = await prisma.cliente.findUnique({ where: { id: req.params.id } });
    if (!c) return reply.code(404).send({ erro: "Cliente não encontrado" });
    if (c.cobranca !== "EXTERNA") return reply.code(409).send({ erro: "Só para clientes de cobrança externa. Clientes do Asaas voltam com uma nova assinatura." });
    if (c.removidoEm) return reply.code(409).send({ erro: "Cliente removido. Restaure o cadastro antes." });
    if (c.status !== "CANCELADO") return reply.code(409).send({ erro: "O cliente não está cancelado." });
    const { observacoes } = await anotar(c, "REATIVADO");
    const cliente = await prisma.cliente.update({
      where: { id: c.id },
      data: { status: "ATIVO", canceladoEm: null, motivoCancelamento: null, detalheCancelamento: null, canceladoPor: null, observacoes },
    });
    await auditar(req, "cliente.reativar-externo", "Cliente", c.id, {});
    return cliente;
  });

  // ---------- POST restaurar (somente admin) ----------
  app.post<{ Params: { id: string } }>("/clientes/:id/restaurar", { preHandler: somenteAdmin }, async (req, reply) => {
    const c = await prisma.cliente.findUnique({ where: { id: req.params.id } });
    if (!c) return reply.code(404).send({ erro: "Cliente não encontrado" });
    if (!c.removidoEm) return reply.code(409).send({ erro: "Cliente não está removido." });

    if (c.asaasCustomerId) await pagamentos.restaurarCliente(c.asaasCustomerId);
    // restaurar não traz de volta as assinaturas: o cliente segue CANCELADO até ganhar uma nova assinatura
    const cliente = await prisma.cliente.update({ where: { id: c.id }, data: { removidoEm: null } });
    await auditar(req, "cliente.restaurar", "Cliente", c.id, { asaasCustomerId: c.asaasCustomerId });
    return cliente;
  });
}
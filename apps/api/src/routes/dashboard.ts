import type { FastifyInstance } from "fastify";
import type { Periodicidade } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { FATOR_MENSAL } from "../services/assinaturas.js";

const MESES = { MENSAL: 1, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12 } satisfies Record<Periodicidade, number>;
const DIA = 86_400_000;

// valor mensal do plano (cliente sem plano conta 0)
const mensal = (p: { valor: unknown; periodicidade: Periodicidade } | null) => (p ? Number(p.valor) / MESES[p.periodicidade] : 0);
const chaveMes = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const variacao = (atual: number, anterior: number) =>
  anterior === 0 ? null : Math.round(((atual - anterior) / anterior) * 1000) / 10;

export async function dashboardRoutes(app: FastifyInstance) {
  app.get("/dashboard", async () => {
    const agora = new Date();
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const ha30d = new Date(agora.getTime() - 30 * DIA);
    const inicio12m = new Date(agora.getFullYear(), agora.getMonth() - 11, 1);

    // só os campos usados nos cálculos (evita trazer o cadastro inteiro de milhares de clientes)
    const clientes = await prisma.cliente.findMany({
      where: { ativadoEm: { not: null }, cobranca: "ASAAS" },
      select: {
        id: true, status: true, ativadoEm: true, canceladoEm: true,
        plano: { select: { valor: true, periodicidade: true } },
      },
    });

    const ativos = clientes.filter((c) => c.status === "ATIVO" || c.status === "INADIMPLENTE");
    const ativosAntes = clientes.filter(
      (c) => c.ativadoEm! < inicioMes && (!c.canceladoEm || c.canceladoEm >= inicioMes),
    );

    // MRR = assinaturas ativas no Asaas (valor real, já com descontos), convertidas para mensal.
    // Clientes ativos sem nenhuma assinatura (ex.: cadastros antigos) entram pelo valor do plano.
    const subsAtivas = await prisma.assinatura.findMany({
      where: { removida: false, situacao: "ACTIVE", cliente: { removidoEm: null } },
      select: { valor: true, ciclo: true, criadaEm: true, clienteId: true },
    });
    const mensalSub = (s: { valor: unknown; ciclo: string }) => Number(s.valor) * (FATOR_MENSAL[s.ciclo] ?? 1);
    const comAssinatura = new Set(
      (await prisma.assinatura.findMany({ where: { removida: false }, select: { clienteId: true }, distinct: ["clienteId"] }))
        .map((x) => x.clienteId),
    );
    const semAssinatura = (c: { id: string }) => !comAssinatura.has(c.id);

    const mrr =
      subsAtivas.reduce((t, s) => t + mensalSub(s), 0) +
      ativos.filter(semAssinatura).reduce((t, c) => t + mensal(c.plano), 0);
    const mrrAntes =
      subsAtivas.filter((s) => s.criadaEm && s.criadaEm < inicioMes).reduce((t, s) => t + mensalSub(s), 0) +
      ativosAntes.filter(semAssinatura).reduce((t, c) => t + mensal(c.plano), 0);

    const novas = clientes.filter((c) => c.ativadoEm! >= ha30d);
    const cancelMes = clientes.filter((c) => c.canceladoEm && c.canceladoEm >= inicioMes).length;

    // inadimplência calculada no banco: uma linha por cliente com cobrança vencida
    const vencidas = await prisma.cobranca.groupBy({
      by: ["clienteId"],
      where: {
        cliente: { status: { in: ["ATIVO", "INADIMPLENTE"] }, removidoEm: null },
        OR: [{ status: "VENCIDA" }, { status: "PENDENTE", vencimento: { lt: agora } }],
      },
      _sum: { valor: true },
    });
    const inadimplentes = vencidas.length;

    const permanencias = clientes.map(
      (c) => ((c.canceladoEm ?? agora).getTime() - c.ativadoEm!.getTime()) / DIA,
    );
    const tempoMedioDias = permanencias.length
      ? Math.round(permanencias.reduce((a, b) => a + b, 0) / permanencias.length)
      : 0;
    const ticketMedio = ativos.length ? mrr / ativos.length : 0;

    // Séries dos últimos 12 meses
    const meses: string[] = [];
    for (let i = 0; i < 12; i++) meses.push(chaveMes(new Date(inicio12m.getFullYear(), inicio12m.getMonth() + i, 1)));

    const pagas = await prisma.cobranca.findMany({
      where: { status: "PAGA", pagaEm: { gte: inicio12m } },
      select: { valor: true, pagaEm: true },
    });
    const fat = new Map(meses.map((m) => [m, 0]));
    for (const p of pagas) {
      const k = chaveMes(p.pagaEm!);
      if (fat.has(k)) fat.set(k, fat.get(k)! + Number(p.valor));
    }

    const atv = new Map(meses.map((m) => [m, { novos: 0, cancelamentos: 0 }]));
    for (const c of clientes) {
      const a = atv.get(chaveMes(c.ativadoEm!));
      if (a) a.novos++;
      if (c.canceladoEm) {
        const x = atv.get(chaveMes(c.canceladoEm));
        if (x) x.cancelamentos++;
      }
    }

    // cadastrados que ainda não pagaram a primeira cobrança
    const aguardando = await prisma.cliente.findMany({
      where: { status: "AGUARDANDO_PAGAMENTO", removidoEm: null, cobranca: "ASAAS" },
      include: { plano: { include: { produto: true } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    const ultimosPagamentos = await prisma.cobranca.findMany({
      where: { status: "PAGA" },
      include: { cliente: { select: { nome: true } } },
      orderBy: { pagaEm: "desc" },
      take: 5,
    });

    return {
      kpis: {
        clientesAtivos: ativos.length,
        clientesAtivosVariacao: variacao(ativos.length, ativosAntes.length),
        mrr,
        mrrVariacao: variacao(mrr, mrrAntes),
        novosClientes30d: novas.length,
        valorNovosClientes30d: novas.reduce((s, c) => s + mensal(c.plano), 0),
        taxaCancelamento: ativosAntes.length ? Math.round((cancelMes / ativosAntes.length) * 1000) / 10 : 0,
        inadimplentes,
        valorInadimplencia: vencidas.reduce((s, c) => s + Number(c._sum.valor ?? 0), 0),
        ltv: ticketMedio * (tempoMedioDias / 30),
        tempoMedioDias,
        cac: null as number | null, // sem fonte de mídia paga ainda
      },
      faturamentoMensal: meses.map((mes) => ({ mes, valor: Math.round(fat.get(mes)! * 100) / 100 })),
      novosPorMes: meses.map((mes) => ({ mes, ...atv.get(mes)! })),
      aguardandoPagamento: aguardando.map((c) => ({
        id: c.id,
        cliente: c.nome,
        plano: c.plano?.nome ?? "Sem plano",
        produto: c.plano?.produto.nome ?? "—",
        desde: c.createdAt,
      })),
      ultimosPagamentos: ultimosPagamentos.map((c) => ({
        id: c.id,
        cliente: c.cliente.nome,
        valor: Number(c.valor),
        metodo: c.metodo,
        pagaEm: c.pagaEm,
      })),
    };
  });

  // Atividade em tempo real: o que o Asaas avisou pelo webhook nas últimas 72 h
  app.get("/dashboard/atividade", async () => {
    const EVENTOS: Record<string, "PAGAMENTO" | "RECEBIDO" | "FATURA" | "BOLETO" | "VENCIDA" | "ESTORNO"> = {
      PAYMENT_CONFIRMED: "PAGAMENTO",
      PAYMENT_RECEIVED: "RECEBIDO",
      PAYMENT_CHECKOUT_VIEWED: "FATURA",
      PAYMENT_BANK_SLIP_VIEWED: "BOLETO",
      PAYMENT_OVERDUE: "VENCIDA",
      PAYMENT_REFUNDED: "ESTORNO",
    };
    const desde = new Date(Date.now() - 3 * DIA);
    const [eventos, ultimo, hoje] = await Promise.all([
      prisma.webhookEvento.findMany({
        where: { provedor: "asaas", evento: { in: Object.keys(EVENTOS) }, createdAt: { gte: desde } },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: { id: true, evento: true, createdAt: true, payload: true },
      }),
      prisma.webhookEvento.findFirst({ where: { provedor: "asaas" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
      prisma.webhookEvento.count({ where: { provedor: "asaas", createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } } }),
    ]);
    const pagamento = (e: { payload: unknown }) =>
      ((e.payload ?? {}) as { payment?: { id?: string; customer?: string; value?: number; billingType?: string; description?: string } }).payment ?? {};
    const ids = [...new Set(eventos.map((e) => pagamento(e).customer).filter((x): x is string => !!x))];
    const clientes = ids.length
      ? await prisma.cliente.findMany({ where: { asaasCustomerId: { in: ids } }, select: { id: true, nome: true, asaasCustomerId: true } })
      : [];
    return {
      webhook: { ultimoAviso: ultimo?.createdAt ?? null, avisosHoje: hoje },
      eventos: eventos.map((e) => {
        const p = pagamento(e);
        const c = clientes.find((x) => x.asaasCustomerId === p.customer);
        return {
          id: e.id,
          tipo: EVENTOS[e.evento]!,
          em: e.createdAt,
          cliente: c?.nome ?? null,
          clienteId: c?.id ?? null,
          valor: p.value != null ? Number(p.value) : null,
          metodo: p.billingType ?? null,
          descricao: p.description ?? null,
        };
      }),
    };
  });
}
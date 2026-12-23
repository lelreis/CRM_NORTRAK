// Softruck (rastreamento): importação manual e dados de rastreamento da ficha do cliente.
// Só LEITURA na Softruck. O CRM não envia comandos aos rastreadores (decisão do projeto).
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { somenteAdmin } from "../auth/plugin.js";
import { auditar } from "../lib/auditoria.js";
import { softruck } from "../integrations/softruck/softruck.client.js";
import {
  importarSoftruck,
  type ResumoImportacaoSoftruck,
} from "../services/softruck-importacao.js";
import {
  alterarAcessoCliente,
  pendenciasAcesso,
  usuariosDoCliente,
} from "../services/softruck.acesso.js";

type Importacao = {
  situacao: "EXECUTANDO" | "CONCLUIDA" | "FALHOU";
  iniciadaEm: string;
  concluidaEm: string | null;
  etapa: string;
  resumo: ResumoImportacaoSoftruck | null;
  erro: string | null;
};

// uma importação por vez (fica em memória enquanto a API está ligada)
let atual: Importacao | null = null;

async function ultimaConcluida() {
  const a = await prisma.auditoria.findFirst({
    where: { acao: "softruck.importar" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return a?.createdAt.toISOString() ?? null;
}

export async function softruckRoutes(app: FastifyInstance) {
  app.get("/softruck/importacao", async () => ({
    ativo: softruck.ativo,
    importacao: atual,
    ultimaEm: atual?.concluidaEm ?? (await ultimaConcluida()),
  }));

  app.post(
    "/softruck/importacao",
    { preHandler: somenteAdmin },
    async (req, reply) => {
      if (!softruck.ativo)
        return reply
          .code(400)
          .send({
            erro: "Integração Softruck desligada: preencha apps/api/.env.softruck e reinicie a API.",
          });
      if (atual?.situacao === "EXECUTANDO") return { importacao: atual };

      const imp: Importacao = {
        situacao: "EXECUTANDO",
        iniciadaEm: new Date().toISOString(),
        concluidaEm: null,
        etapa: "iniciando",
        resumo: null,
        erro: null,
      };
      atual = imp;
      // roda em segundo plano (leva 1 a 2 minutos); o painel acompanha pelo GET
      void importarSoftruck((m) => {
        imp.etapa = m;
      })
        .then(async (resumo) => {
          Object.assign(imp, {
            situacao: "CONCLUIDA",
            resumo,
            etapa: "fim",
            concluidaEm: new Date().toISOString(),
          });
          await auditar(req, "softruck.importar", "Softruck", null, { resumo });
        })
        .catch((e: unknown) => {
          req.log.error({ e }, "importação Softruck falhou");
          Object.assign(imp, {
            situacao: "FALHOU",
            erro: e instanceof Error ? e.message : "erro inesperado",
            concluidaEm: new Date().toISOString(),
          });
        });
      return reply.code(202).send({ importacao: imp });
    },
  );

  /** Rastreamento do cliente: veículos, rastreadores, chips e quem acessa o app. */
  app.get<{ Params: { id: string } }>(
    "/clientes/:id/rastreamento",
    async (req, reply) => {
      const cliente = await prisma.cliente.findUnique({
        where: { id: req.params.id },
        select: { id: true, softruckUsuario: true, softruckEmpresa: true },
      });
      if (!cliente)
        return reply.code(404).send({ erro: "Cliente não encontrado" });

      const ultimaEm = await ultimaConcluida();
      const emp = cliente.softruckEmpresa;
      const usu = cliente.softruckUsuario;
      if (!emp && !usu)
        return {
          ativo: softruck.ativo,
          tipo: null,
          ultimaEm,
          veiculos: [],
          usuarios: [],
        };

      // empresa: veículos e usuários da empresa · pessoa física: veículos que o usuário acessa
      const veiculoIds = emp
        ? (
            await prisma.softruckVeiculo.findMany({
              where: { empresaId: emp.id, removidoEm: null },
              select: { id: true },
            })
          ).map((v) => v.id)
        : (
            await prisma.softruckVeiculoUsuario.findMany({
              where: { usuarioId: usu!.id },
              select: { veiculoId: true },
            })
          ).map((v) => v.veiculoId);

      const [veiculos, dispositivos, acessos] = await Promise.all([
        prisma.softruckVeiculo.findMany({
          where: { id: { in: veiculoIds }, removidoEm: null },
          orderBy: { placa: "asc" },
        }),
        prisma.softruckDispositivo.findMany({
          where: { veiculoId: { in: veiculoIds }, removidoEm: null },
          orderBy: { principal: "desc" },
        }),
        prisma.softruckVeiculoUsuario.findMany({
          where: { veiculoId: { in: veiculoIds } },
        }),
      ]);
      const chips = await prisma.softruckChip.findMany({
        where: {
          id: {
            in: dispositivos
              .map((d) => d.chipId)
              .filter((x): x is string => !!x),
          },
        },
        select: {
          id: true,
          numero: true,
          serial: true,
          operadora: true,
          provedor: true,
        },
      });

      const idsUsuarios = new Set(acessos.map((a) => a.usuarioId));
      if (usu) idsUsuarios.add(usu.id);
      const usuariosLista = await prisma.softruckUsuario.findMany({
        where: emp
          ? {
              OR: [{ empresaId: emp.id }, { id: { in: [...idsUsuarios] } }],
              removidoEm: null,
            }
          : { id: { in: [...idsUsuarios] }, removidoEm: null },
        select: {
          id: true,
          nome: true,
          username: true,
          email: true,
          inativoEm: true,
        },
        orderBy: { nome: "asc" },
      });
      const nomeUsuario = new Map(usuariosLista.map((u) => [u.id, u.nome]));
      const doCliente = (await usuariosDoCliente(cliente.id)) ?? [];
      const chipPorId = new Map(chips.map((c) => [c.id, c]));

      return {
        ativo: softruck.ativo,
        tipo: emp ? "empresa" : "pessoa",
        ultimaEm,
        conta: emp
          ? { nome: emp.fantasia ?? emp.nome, inativoEm: emp.inativaEm }
          : { nome: usu!.nome, inativoEm: usu!.inativoEm },
        veiculos: veiculos.map((v) => ({
          id: v.id,
          placa: v.placa,
          descricao: [v.marca, v.modelo, v.ano].filter(Boolean).join(" "),
          cor: v.cor,
          tipo: v.tipo,
          inativoEm: v.inativoEm,
          rastreadores: dispositivos
            .filter((d) => d.veiculoId === v.id)
            .map((d) => ({
              id: d.id,
              nome: d.nome,
              imei: d.imei,
              principal: d.principal,
              chip: d.chipId ? (chipPorId.get(d.chipId) ?? null) : null,
            })),
          usuarios: acessos
            .filter((a) => a.veiculoId === v.id)
            .map((a) => nomeUsuario.get(a.usuarioId) ?? "—"),
        })),
        usuarios: usuariosLista.map((u) => ({
          id: u.id,
          nome: u.nome,
          login: u.username ?? u.email,
          ativo: !u.inativoEm,
        })),
        // usuários que o botão "Inativar/Reativar acesso" altera
        acesso: {
          total: doCliente.length,
          ativos: doCliente.filter((u) => !u.inativoEm).length,
        },
      };
    },
  );

  /** Cadastros da Softruck que ainda não têm cliente no CRM (para trazer como cobrança externa). */
  app.get("/softruck/sem-cliente", { preHandler: somenteAdmin }, async () => {
    const principais = (
      await prisma.softruckEmpresa.findMany({
        where: { principal: true, removidoEm: null },
        select: { id: true },
      })
    ).map((e) => e.id);
    const [empresas, usuarios, veiculos, acessos] = await Promise.all([
      prisma.softruckEmpresa.findMany({
        where: { principal: false, removidoEm: null, clienteId: null },
        orderBy: { nome: "asc" },
      }),
      prisma.softruckUsuario.findMany({
        where: {
          empresaId: { in: principais },
          removidoEm: null,
          clienteId: null,
        },
        orderBy: { nome: "asc" },
      }),
      prisma.softruckVeiculo.groupBy({
        by: ["empresaId"],
        where: { removidoEm: null },
        _count: true,
      }),
      prisma.softruckVeiculoUsuario.groupBy({
        by: ["usuarioId"],
        _count: true,
      }),
    ]);
    const docs = [
      ...empresas.map((e) => e.cnpj),
      ...usuarios.map((u) => u.cpf),
    ].filter((d): d is string => !!d);
    const jaNoCrm = new Set(
      (
        await prisma.cliente.findMany({
          where: { cpfCnpj: { in: docs } },
          select: { cpfCnpj: true },
        })
      ).map((c) => c.cpfCnpj),
    );
    const veicEmp = new Map(veiculos.map((v) => [v.empresaId, v._count]));
    const veicUsu = new Map(acessos.map((a) => [a.usuarioId, a._count]));
    return {
      empresas: empresas.map((e) => ({
        id: e.id,
        nome: e.fantasia ?? e.nome,
        documento: e.cnpj,
        email: e.email,
        veiculos: veicEmp.get(e.id) ?? 0,
        conflito: !!e.cnpj && jaNoCrm.has(e.cnpj),
      })),
      usuarios: usuarios.map((u) => ({
        id: u.id,
        nome: u.nome,
        documento: u.cpf,
        email: u.email,
        veiculos: veicUsu.get(u.id) ?? 0,
        conflito: !!u.cpf && jaNoCrm.has(u.cpf),
      })),
    };
  });

  /** Cria no CRM, como cobrança EXTERNA, os cadastros escolhidos. Não altera nada na Softruck nem no Asaas. */
  app.post(
    "/softruck/criar-clientes",
    { preHandler: somenteAdmin },
    async (req) => {
      const { empresas, usuarios } = z
        .object({
          empresas: z.array(z.string()).max(500).default([]),
          usuarios: z.array(z.string()).max(500).default([]),
        })
        .parse(req.body);
      const nota = "Trazido da Softruck (cobrança externa).";
      let criados = 0;
      const pulados: string[] = [];

      const criar = async (d: {
        nome: string;
        email: string | null;
        documento: string | null;
        celular: string | null;
      }) => {
        if (
          d.documento &&
          (await prisma.cliente.findUnique({
            where: { cpfCnpj: d.documento },
            select: { id: true },
          }))
        ) {
          pulados.push(`${d.nome}: já existe um cliente com esse CPF/CNPJ`);
          return null;
        }
        const c = await prisma.cliente.create({
          data: {
            nome: d.nome,
            email: d.email ?? "",
            cpfCnpj: d.documento,
            celular:
              d.celular && /^\d{10,11}$/.test(d.celular.replace(/\D/g, ""))
                ? d.celular.replace(/\D/g, "")
                : null,
            cobranca: "EXTERNA",
            status: "ATIVO",
            observacoes: nota,
          },
        });
        criados++;
        return c.id;
      };

      for (const e of await prisma.softruckEmpresa.findMany({
        where: {
          id: { in: empresas },
          principal: false,
          clienteId: null,
          removidoEm: null,
        },
      })) {
        const id = await criar({
          nome: e.fantasia ?? e.nome,
          email: e.email,
          documento: e.cnpj,
          celular: null,
        });
        if (id)
          await prisma.softruckEmpresa.update({
            where: { id: e.id },
            data: { clienteId: id },
          });
      }
      for (const u of await prisma.softruckUsuario.findMany({
        where: { id: { in: usuarios }, clienteId: null, removidoEm: null },
      })) {
        const id = await criar({
          nome: u.nome,
          email: u.email,
          documento: u.cpf,
          celular: u.telefone,
        });
        if (id)
          await prisma.softruckUsuario.update({
            where: { id: u.id },
            data: { clienteId: id },
          });
      }
      await auditar(req, "softruck.criar-clientes", "Cliente", null, {
        criados,
        pulados: pulados.length,
      });
      return { criados, pulados };
    },
  );

  /** Inadimplentes que ainda acessam o app, e clientes em dia que estão sem acesso. */
  app.get(
    "/softruck/pendencias-acesso",
    { preHandler: somenteAdmin },
    async () =>
      softruck.ativo
        ? pendenciasAcesso()
        : { inadimplentesComAcesso: [], emDiaSemAcesso: [] },
  );

  /** Inativa ou reativa o acesso ao app do cliente na Softruck. Manual, com confirmação na tela. */
  app.post<{ Params: { id: string } }>(
    "/clientes/:id/acesso-app",
    { preHandler: somenteAdmin },
    async (req, reply) => {
      if (!softruck.ativo)
        return reply.code(400).send({ erro: "Integração Softruck desligada." });
      const { acao } = z
        .object({ acao: z.enum(["inativar", "reativar"]) })
        .parse(req.body);
      const r = await alterarAcessoCliente(req.params.id, acao);
      await auditar(req, `softruck.acesso.${acao}`, "Cliente", req.params.id, {
        alterados: r.alterados.length,
        falhas: r.falhas.length,
        total: r.total,
      });
      return r;
    },
  );
}

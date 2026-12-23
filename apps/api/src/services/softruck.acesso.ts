// Acesso ao app da Softruck por inadimplência. SEMPRE manual: quem chama é o botão com confirmação.
// Só mexe no login dos usuários; veículos, rastreadores e histórico continuam funcionando.
import { prisma } from "../lib/prisma.js";
import { softruck } from "../integrations/softruck/softruck.client.js";
import { IntegracaoError } from "../integrations/types.js";

/** Usuários da Softruck ligados ao cliente: pessoa física = o próprio usuário · empresa = todos os usuários dela. */
export async function usuariosDoCliente(clienteId: string) {
  const c = await prisma.cliente.findUnique({
    where: { id: clienteId },
    select: { softruckUsuario: { select: { id: true } }, softruckEmpresa: { select: { id: true, principal: true } } },
  });
  if (!c) return null;
  const ids = new Set<string>();
  if (c.softruckUsuario) ids.add(c.softruckUsuario.id);
  if (c.softruckEmpresa && !c.softruckEmpresa.principal) {
    for (const u of await prisma.softruckUsuario.findMany({ where: { empresaId: c.softruckEmpresa.id, removidoEm: null }, select: { id: true } })) ids.add(u.id);
  }
  return prisma.softruckUsuario.findMany({
    where: { id: { in: [...ids] }, removidoEm: null },
    select: { id: true, nome: true, inativoEm: true },
  });
}

/** Inativa ou reativa o acesso ao app. Continua nos outros usuários se um falhar, e devolve o que aconteceu. */
export async function alterarAcessoCliente(clienteId: string, acao: "inativar" | "reativar") {
  const usuarios = await usuariosDoCliente(clienteId);
  if (!usuarios) throw new IntegracaoError("softruck", "cliente não encontrado.", 404);
  if (!usuarios.length) throw new IntegracaoError("softruck", "este cliente não tem usuário ligado na Softruck. Rode “Sincronizar com Softruck”.", 400);

  const alvo = usuarios.filter((u) => (acao === "inativar" ? !u.inativoEm : !!u.inativoEm));
  const alterados: string[] = [];
  const falhas: { nome: string; erro: string }[] = [];
  for (const u of alvo) {
    try {
      await softruck.alterarAcessoUsuario(u.id, acao === "inativar" ? "inactive" : "active");
      await prisma.softruckUsuario.update({ where: { id: u.id }, data: { inativoEm: acao === "inativar" ? new Date() : null } });
      alterados.push(u.nome);
    } catch (e) {
      falhas.push({ nome: u.nome, erro: e instanceof Error ? e.message : "erro" });
    }
  }
  return { total: usuarios.length, jaEstavam: usuarios.length - alvo.length, alterados, falhas };
}

/** Pendências de acesso: inadimplentes que ainda acessam o app · e clientes em dia que estão sem acesso. */
export async function pendenciasAcesso() {
  const ligados = await prisma.cliente.findMany({
    where: {
      cobranca: "ASAAS",
      removidoEm: null,
      status: { in: ["INADIMPLENTE", "ATIVO"] },
      OR: [{ softruckUsuario: { isNot: null } }, { softruckEmpresa: { isNot: null } }],
    },
    select: {
      id: true, nome: true, status: true,
      cobrancas: { where: { status: "VENCIDA" }, select: { valor: true, vencimento: true } },
    },
  });
  const agora = Date.now();
  const inadimplentesComAcesso: { id: string; nome: string; usuariosAtivos: number; emAberto: number; diasAtraso: number }[] = [];
  const emDiaSemAcesso: { id: string; nome: string; usuariosInativos: number }[] = [];
  for (const c of ligados) {
    const usuarios = (await usuariosDoCliente(c.id)) ?? [];
    if (!usuarios.length) continue;
    const ativos = usuarios.filter((u) => !u.inativoEm).length;
    const inativos = usuarios.length - ativos;
    if (c.status === "INADIMPLENTE" && ativos > 0) {
      let maisAntiga: Date | null = null;
      for (const x of c.cobrancas) if (!maisAntiga || x.vencimento < maisAntiga) maisAntiga = x.vencimento;
      inadimplentesComAcesso.push({
        id: c.id, nome: c.nome, usuariosAtivos: ativos,
        emAberto: c.cobrancas.reduce((t, x) => t + Number(x.valor), 0),
        diasAtraso: maisAntiga ? Math.max(0, Math.floor((agora - (maisAntiga as Date).getTime()) / 86_400_000)) : 0,
      });
    } else if (c.status === "ATIVO" && inativos > 0) {
      emDiaSemAcesso.push({ id: c.id, nome: c.nome, usuariosInativos: inativos });
    }
  }
  inadimplentesComAcesso.sort((a, b) => b.diasAtraso - a.diasAtraso);
  return { inadimplentesComAcesso, emDiaSemAcesso };
}
// Importação Softruck → CRM. SOMENTE LEITURA na Softruck: só lista e grava a cópia no banco do CRM.
// Depois liga cada cadastro ao cliente do CRM pelo documento:
//   empresa (CNPJ) que não é a principal → cliente com o mesmo CNPJ
//   usuário (CPF) da empresa principal   → cliente com o mesmo CPF (pessoa física)
// Ligações já feitas não são desfeitas. Funcionários (sem cliente no CRM) simplesmente ficam sem par.
import { prisma } from "../lib/prisma.js";
import { soDigitos } from "../lib/documento.js";
import { softruck, type RecursoSoftruck } from "../integrations/softruck/softruck.client.js";

type Item = {
  id: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { id?: string | null } | null | undefined>;
};
type Lista = { data?: Item[]; count?: number };

const POR_PAGINA = 50;

/** Todas as páginas de uma listagem. */
async function listarTodos(recurso: RecursoSoftruck, aviso?: (m: string) => void) {
  const porId = new Map<string, Item>();
  for (let page = 1; page <= 500; page++) {
    const r = (await softruck.listar<Lista>(recurso, { limit: POR_PAGINA, page, count: true })) ?? {};
    const itens = Array.isArray(r.data) ? r.data : [];
    for (const i of itens) if (i?.id) porId.set(String(i.id), i);
    const total = typeof r.count === "number" ? r.count : null;
    aviso?.(`${recurso}: ${porId.size}${total !== null ? ` de ${total}` : ""}`);
    if (!itens.length || (total !== null ? porId.size >= total : itens.length < POR_PAGINA)) break;
  }
  return [...porId.values()];
}

const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const data = (v: unknown) => {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const doc = (v: unknown) => {
  const d = soDigitos(txt(v) ?? "");
  return d || null;
};
const rel = (i: Item, ...nomes: string[]) => {
  for (const n of nomes) {
    const id = i.relationships?.[n]?.id;
    if (id) return String(id);
  }
  return null;
};

export type ResumoImportacaoSoftruck = Awaited<ReturnType<typeof importarSoftruck>>;

export async function importarSoftruck(aviso?: (m: string) => void) {
  if (!softruck.ativo) throw new Error("Integração Softruck desligada: preencha apps/api/.env.softruck");
  const inicio = new Date();

  // 1. Busca tudo primeiro: se a Softruck falhar no meio, nada é gravado pela metade
  const empresas = await listarTodos("enterprises", aviso);
  const usuarios = await listarTodos("users", aviso);
  const veiculos = await listarTodos("vehicles", aviso);
  const dispositivos = await listarTodos("devices", aviso);
  const chips = await listarTodos("chips", aviso);

  // ligações de cada veículo (2 consultas por veículo, respeitando o limite por minuto)
  const veiculoDoDispositivo = new Map<string, { veiculoId: string; principal: boolean }>();
  const acessos: { veiculoId: string; usuarioId: string }[] = [];
  let n = 0;
  for (const v of veiculos) {
    const [disp, usu] = [
      (await softruck.associacoesVeiculo<Lista>(v.id, "devices")) ?? {},
      (await softruck.associacoesVeiculo<Lista>(v.id, "users")) ?? {},
    ];
    for (const a of Array.isArray(disp.data) ? disp.data : []) {
      if (a.attributes?.deleted_at) continue; // ligação desfeita
      const d = rel(a, "device");
      if (d) veiculoDoDispositivo.set(d, { veiculoId: v.id, principal: a.attributes?.is_main_device === true });
    }
    for (const a of Array.isArray(usu.data) ? usu.data : []) {
      if (a.attributes?.deleted_at) continue;
      const u = rel(a, "user");
      if (u && !acessos.some((x) => x.veiculoId === v.id && x.usuarioId === u)) acessos.push({ veiculoId: v.id, usuarioId: u });
    }
    if (++n % 10 === 0 || n === veiculos.length) aviso?.(`ligações dos veículos: ${n} de ${veiculos.length}`);
  }
  aviso?.("gravando no banco do CRM...");

  // 2. Grava a cópia (não mexe na ligação com o cliente, que é feita no passo 3)
  for (const e of empresas) {
    const a = e.attributes ?? {};
    const d = {
      nome: txt(a.name) ?? txt(a.fantasy_name) ?? "(sem nome)",
      fantasia: txt(a.fantasy_name),
      cnpj: doc(a.cnpj),
      email: txt(a.email),
      principal: a.main_client === true,
      inativaEm: data(a.deactivated_at),
      vistoEm: inicio,
      removidoEm: null,
    };
    await prisma.softruckEmpresa.upsert({ where: { id: e.id }, create: { id: e.id, ...d }, update: d });
  }
  for (const u of usuarios) {
    const a = u.attributes ?? {};
    const d = {
      nome: txt(a.name) ?? txt(a.username) ?? "(sem nome)",
      username: txt(a.username),
      email: txt(a.email),
      cpf: doc(a.cpf) ?? doc(a.document_number),
      telefone: txt(a.phone1) ?? txt(a.phone2),
      empresaId: rel(u, "enterprise", "enterprises"),
      inativoEm: data(a.deactivated_at),
      vistoEm: inicio,
      removidoEm: null,
    };
    await prisma.softruckUsuario.upsert({ where: { id: u.id }, create: { id: u.id, ...d }, update: d });
  }
  for (const v of veiculos) {
    const a = v.attributes ?? {};
    const d = {
      placa: txt(a.plate)?.toUpperCase() ?? null,
      marca: txt(a.brand_name) ?? txt(a.brand),
      modelo: txt(a.model_name) ?? txt(a.model),
      ano: txt(a.year),
      cor: txt(a.color),
      tipo: txt(a.type_name) ?? txt(a.type),
      empresaId: rel(v, "enterprises", "enterprise"),
      inativoEm: data(a.deactivated_at),
      vistoEm: inicio,
      removidoEm: null,
    };
    await prisma.softruckVeiculo.upsert({ where: { id: v.id }, create: { id: v.id, ...d }, update: d });
  }
  for (const x of dispositivos) {
    const a = x.attributes ?? {};
    const d = {
      nome: txt(a.name),
      imei: txt(a.imei),
      modeloId: rel(x, "type"),
      chipId: rel(x, "chip"),
      empresaId: rel(x, "enterprise", "enterprises"),
      veiculoId: veiculoDoDispositivo.get(x.id)?.veiculoId ?? null,
      principal: veiculoDoDispositivo.get(x.id)?.principal ?? false,
      vistoEm: inicio,
      removidoEm: null,
    };
    await prisma.softruckDispositivo.upsert({ where: { id: x.id }, create: { id: x.id, ...d }, update: d });
  }
  for (const c of chips) {
    const a = c.attributes ?? {};
    // apn_password é ignorado de propósito
    const d = {
      serial: txt(a.serial),
      numero: txt(a.number),
      operadora: txt(a.carrier),
      provedor: txt(a.service_provider),
      apn: txt(a.apn),
      empresaId: rel(c, "enterprise", "enterprises"),
      arquivadoEm: data(a.archived_at),
      vistoEm: inicio,
      removidoEm: null,
    };
    await prisma.softruckChip.upsert({ where: { id: c.id }, create: { id: c.id, ...d }, update: d });
  }

  // acessos ao app: troca a lista inteira pela atual
  await prisma.$transaction([
    prisma.softruckVeiculoUsuario.deleteMany({}),
    prisma.softruckVeiculoUsuario.createMany({ data: acessos, skipDuplicates: true }),
  ]);

  // o que não veio desta vez foi removido na Softruck
  const naoVisto = { vistoEm: { lt: inicio }, removidoEm: null };
  const removidos = {
    empresas: (await prisma.softruckEmpresa.updateMany({ where: naoVisto, data: { removidoEm: inicio } })).count,
    // usuário com acesso inativado pode não vir na listagem da Softruck: não conta como removido
    usuarios: (await prisma.softruckUsuario.updateMany({ where: { ...naoVisto, inativoEm: null }, data: { removidoEm: inicio } })).count,
    veiculos: (await prisma.softruckVeiculo.updateMany({ where: naoVisto, data: { removidoEm: inicio } })).count,
    dispositivos: (await prisma.softruckDispositivo.updateMany({ where: naoVisto, data: { removidoEm: inicio } })).count,
    chips: (await prisma.softruckChip.updateMany({ where: naoVisto, data: { removidoEm: inicio } })).count,
  };

  // 3. Liga ao cliente do CRM pelo documento
  const principais = await prisma.softruckEmpresa.findMany({ where: { principal: true, removidoEm: null }, select: { id: true } });
  const idsPrincipais = principais.map((p) => p.id);

  const clientes = await prisma.cliente.findMany({
    where: { cpfCnpj: { not: null }, removidoEm: null },
    select: { id: true, cpfCnpj: true, softruckUsuario: { select: { id: true } }, softruckEmpresa: { select: { id: true } } },
  });
  const porDoc = new Map(clientes.map((c) => [c.cpfCnpj!, c]));
  const usados = new Set(clientes.filter((c) => c.softruckUsuario || c.softruckEmpresa).map((c) => c.id));
  const duplicados: string[] = [];

  const empresasSemLigacao = await prisma.softruckEmpresa.findMany({
    where: { principal: false, removidoEm: null, clienteId: null, cnpj: { not: null } },
    select: { id: true, cnpj: true },
  });
  let empresasLigadasAgora = 0;
  for (const e of empresasSemLigacao) {
    const c = porDoc.get(e.cnpj!);
    if (!c) continue;
    if (usados.has(c.id)) {
      duplicados.push(`empresa ${e.id}`);
      continue;
    }
    await prisma.softruckEmpresa.update({ where: { id: e.id }, data: { clienteId: c.id } });
    usados.add(c.id);
    empresasLigadasAgora++;
  }

  const usuariosSemLigacao = idsPrincipais.length
    ? await prisma.softruckUsuario.findMany({
        where: { empresaId: { in: idsPrincipais }, removidoEm: null, clienteId: null, cpf: { not: null } },
        select: { id: true, cpf: true },
      })
    : [];
  let usuariosLigadosAgora = 0;
  for (const u of usuariosSemLigacao) {
    const c = porDoc.get(u.cpf!);
    if (!c) continue;
    if (usados.has(c.id)) {
      duplicados.push(`usuário ${u.id}`);
      continue;
    }
    await prisma.softruckUsuario.update({ where: { id: u.id }, data: { clienteId: c.id } });
    usados.add(c.id);
    usuariosLigadosAgora++;
  }

  // 4. Resumo (só números)
  const ativo = { removidoEm: null };
  const pf = { ...ativo, empresaId: { in: idsPrincipais } };
  const resumo = {
    duracaoSegundos: Math.round((Date.now() - inicio.getTime()) / 1000),
    softruck: {
      empresasPrincipais: idsPrincipais.length,
      empresasClientes: await prisma.softruckEmpresa.count({ where: { ...ativo, principal: false } }),
      empresasLigadasAoCrm: await prisma.softruckEmpresa.count({ where: { ...ativo, principal: false, clienteId: { not: null } } }),
      usuariosPessoaFisica: await prisma.softruckUsuario.count({ where: pf }),
      usuariosPessoaFisicaLigadosAoCrm: await prisma.softruckUsuario.count({ where: { ...pf, clienteId: { not: null } } }),
      usuariosPessoaFisicaSemCpf: await prisma.softruckUsuario.count({ where: { ...pf, cpf: null } }),
      usuariosDeEmpresasClientes: await prisma.softruckUsuario.count({ where: { ...ativo, empresaId: { notIn: idsPrincipais } } }),
      veiculos: await prisma.softruckVeiculo.count({ where: ativo }),
      veiculosComRastreador: new Set([...veiculoDoDispositivo.values()].map((x) => x.veiculoId)).size,
      veiculosComAcessoDeUsuario: new Set(acessos.map((x) => x.veiculoId)).size,
      dispositivos: await prisma.softruckDispositivo.count({ where: ativo }),
      dispositivosEmUso: await prisma.softruckDispositivo.count({ where: { ...ativo, veiculoId: { not: null } } }),
      chips: await prisma.softruckChip.count({ where: ativo }),
    },
    ligacoesNovasNestaImportacao: { empresas: empresasLigadasAgora, usuarios: usuariosLigadosAgora },
    crm: {
      clientesComCpfCnpj: clientes.length,
      ligadosASoftruck: usados.size,
      semCadastroNaSoftruck: clientes.length - usados.size,
    },
    documentoRepetidoNaSoftruck: duplicados.length,
    removidosDaSoftruck: removidos,
  };
  return resumo;
}
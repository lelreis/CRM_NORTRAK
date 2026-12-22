// Importa da Softruck para o CRM: empresas, usuários, veículos, rastreadores e chips.
// SOMENTE LEITURA na Softruck. Pode rodar quantas vezes quiser (atualiza o que já existe).
// Uso: npm run softruck:importar
import { prisma } from "../src/lib/prisma.js";
import { importarSoftruck } from "../src/services/softruck-importacao.js";
import { IntegracaoError } from "../src/integrations/types.js";

try {
  const r = await importarSoftruck((m) => console.log("·", m));
  const s = r.softruck;
  console.log(`
✔ Importação concluída em ${r.duracaoSegundos}s

SOFTRUCK
  Empresa principal ............ ${s.empresasPrincipais}
  Empresas clientes (CNPJ) ..... ${s.empresasClientes}  → ligadas a clientes do CRM: ${s.empresasLigadasAoCrm}
  Usuários pessoa física ....... ${s.usuariosPessoaFisica}  → ligados a clientes do CRM: ${s.usuariosPessoaFisicaLigadosAoCrm}
     sem CPF na Softruck ....... ${s.usuariosPessoaFisicaSemCpf}
  Usuários de empresas clientes  ${s.usuariosDeEmpresasClientes}
  Veículos ..................... ${s.veiculos}
     com rastreador ............ ${s.veiculosComRastreador}
     com usuário no app ........ ${s.veiculosComAcessoDeUsuario}
  Rastreadores ................. ${s.dispositivos}
     em uso (num veículo) ...... ${s.dispositivosEmUso}
     livres (estoque) .......... ${s.dispositivos - s.dispositivosEmUso}
  Chips ........................ ${s.chips}

CRM
  Clientes com CPF/CNPJ ........ ${r.crm.clientesComCpfCnpj}
  Ligados à Softruck ........... ${r.crm.ligadosASoftruck}
  Sem cadastro na Softruck ..... ${r.crm.semCadastroNaSoftruck}

Ligações novas nesta importação: ${r.ligacoesNovasNestaImportacao.empresas} empresas, ${r.ligacoesNovasNestaImportacao.usuarios} usuários
Documento repetido na Softruck (não ligados): ${r.documentoRepetidoNaSoftruck}
Removidos da Softruck desde a última importação: ${JSON.stringify(r.removidosDaSoftruck)}
`);
} catch (e) {
  console.error(
    "✘ Importação falhou:",
    e instanceof IntegracaoError
      ? `${e.message} (status ${e.status})`
      : e instanceof Error
        ? e.message
        : e,
  );
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

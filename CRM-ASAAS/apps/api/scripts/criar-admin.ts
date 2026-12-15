// Cria (ou redefine a senha de) um administrador.
// Uso: npm run admin:criar -w apps/api -- email@empresa.com "Nome Completo"
import { prisma } from "../src/lib/prisma.js";
import { gerarSenhaTemporaria, hashSenha } from "../src/auth/senha.js";

const [email, ...resto] = process.argv.slice(2);
const nome = resto.join(" ").trim();

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Uso: npm run admin:criar -w apps/api -- email@empresa.com "Nome Completo"');
  process.exit(1);
}

const senha = gerarSenhaTemporaria();
const senhaHash = await hashSenha(senha);
const emailNorm = email.trim().toLowerCase();

const u = await prisma.usuario.upsert({
  where: { email: emailNorm },
  create: { email: emailNorm, nome: nome || emailNorm, perfil: "ADMIN", senhaHash, trocarSenha: true },
  update: { perfil: "ADMIN", ativo: true, senhaHash, trocarSenha: true, tentativasFalhas: 0, bloqueadoAte: null },
});
await prisma.sessao.deleteMany({ where: { usuarioId: u.id } });

console.log(`\n  Administrador: ${u.email}`);
console.log(`  Senha temporária: ${senha}`);
console.log("  (troca obrigatória no primeiro login)\n");
await prisma.$disconnect();

import { randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

// scrypt nativo do Node. Parâmetros alinhados às recomendações da OWASP.
const N = 2 ** 16; // custo
const r = 8;
const p = 1;
const KEYLEN = 64;

function scrypt(senha: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((ok, falha) =>
    scryptCb(senha.normalize("NFKC"), salt, keylen, opts, (err, chave) => (err ? falha(err) : ok(chave))),
  );
}

const maxmem = (n: number, rr: number) => 256 * n * rr;

/** Formato: scrypt$N$r$p$salt(base64)$hash(base64) */
export async function hashSenha(senha: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(senha, salt, KEYLEN, { N, r, p, maxmem: maxmem(N, r) });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verificarSenha(senha: string, armazenado: string | null | undefined): Promise<boolean> {
  if (!armazenado) return false;
  const partes = armazenado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [, n, rr, pp, saltB64, hashB64] = partes;
  const esperado = Buffer.from(hashB64!, "base64");
  try {
    const calculado = await scrypt(senha, Buffer.from(saltB64!, "base64"), esperado.length, {
      N: Number(n), r: Number(rr), p: Number(pp), maxmem: maxmem(Number(n), Number(rr)),
    });
    return calculado.length === esperado.length && timingSafeEqual(calculado, esperado);
  } catch {
    return false;
  }
}

/** Hash de uma senha aleatória, usado para gastar o mesmo tempo quando o e-mail não existe. */
let hashFalso: Promise<string> | null = null;
export const hashParaComparacaoFalsa = () => (hashFalso ??= hashSenha(randomBytes(24).toString("hex")));

/** Regras mínimas de senha. Retorna a mensagem de erro ou null se estiver ok. */
export function problemaNaSenha(senha: string): string | null {
  if (senha.length < 10) return "A senha precisa ter pelo menos 10 caracteres.";
  if (senha.length > 128) return "A senha pode ter no máximo 128 caracteres.";
  if (!/[A-Za-zÀ-ÿ]/.test(senha) || !/\d/.test(senha)) return "Use letras e números na senha.";
  return null;
}

/** Senha temporária legível, ex.: "kq7m-x4tr-9pwa". */
export function gerarSenhaTemporaria(): string {
  const alfabeto = "abcdefghjkmnpqrstuvwxyz23456789";
  for (;;) {
    const s = Array.from({ length: 12 }, () => alfabeto[randomInt(alfabeto.length)]).join("");
    const formatada = `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
    if (!problemaNaSenha(formatada)) return formatada;
  }
}

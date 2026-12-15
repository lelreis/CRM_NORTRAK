// Cliente HTTP para Server Components: repassa o cookie de sessão do usuário para a API.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError } from "./api";
import type { UsuarioLogado } from "./types";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:3333";

export async function apiServer<T>(path: string): Promise<T> {
  const jar = await cookies();
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      cache: "no-store",
      headers: { cookie: jar.toString() },
    });
  } catch {
    throw new ApiError(`Não foi possível conectar à API em ${API_URL}. Ela está rodando?`, 0);
  }
  const body = (await res.json().catch(() => ({}))) as { erro?: string; message?: string; codigo?: string };
  if (res.status === 401) redirect("/login");
  if (res.status === 403 && body.codigo === "TROCAR_SENHA") redirect("/trocar-senha");
  if (!res.ok) throw new ApiError(body.erro ?? body.message ?? `Erro ${res.status}`, res.status, body.codigo);
  return body as T;
}

export async function usuarioLogado(): Promise<UsuarioLogado> {
  const { usuario } = await apiServer<{ usuario: UsuarioLogado }>("/auth/me");
  return usuario;
}

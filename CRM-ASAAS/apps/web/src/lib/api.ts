// Cliente HTTP usado nos componentes do navegador ("use client").
// Chama /api/* na mesma origem; o Next repassa para a API (ver next.config.ts).

export class ApiError extends Error {
  constructor(message: string, public status: number, public codigo?: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      cache: "no-store",
      credentials: "same-origin",
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError("Não foi possível conectar à API. Ela está rodando?", 0);
  }
  const body = (await res.json().catch(() => ({}))) as { erro?: string; message?: string; codigo?: string };

  if (res.status === 401 && body.codigo === "NAO_AUTENTICADO") {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
  } else if (res.status === 403 && body.codigo === "TROCAR_SENHA") {
    window.location.href = "/trocar-senha";
  }
  if (!res.ok) throw new ApiError(body.erro ?? body.message ?? `Erro ${res.status}`, res.status, body.codigo);
  return body as T;
}

export const enviar = <T>(path: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown) =>
  api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

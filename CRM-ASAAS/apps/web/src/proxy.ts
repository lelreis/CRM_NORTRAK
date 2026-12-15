import { NextResponse, type NextRequest } from "next/server";

// Verificação rápida: sem cookie de sessão, vai para o login.
// A validação de verdade (sessão existe, não expirou, usuário ativo) é feita na API.
const PUBLICAS = ["/login"];
// logo e favicon da empresa aparecem na tela de login
const PUBLICAS_PREFIXO = ["/marca/"];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const temSessao = req.cookies.has("crm_sessao");

  if (!temSessao && !PUBLICAS.includes(pathname) && !PUBLICAS_PREFIXO.some((p) => pathname.startsWith(p))) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // tudo, menos a API, arquivos do Next e estáticos
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico|webp)$).*)"],
};

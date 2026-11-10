import { NextResponse, type NextRequest } from "next/server"

// Next 16 (ex middleware). Redirección OPTIMISTA: si no hay cookie de sesión,
// manda a /login sin renderizar la página. NO es un control de seguridad
// (ver CVE-2025-29927): el control real es requireStudent() en cada página
// y la verificación de inscripción en cada consulta del aula.
export function proxy(request: NextRequest) {
  if (request.cookies.has("payload-token")) return NextResponse.next()
  const login = new URL("/login", request.url)
  login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`)
  return NextResponse.redirect(login)
}

export const config = {
  matcher: ["/mi-academia/:path*"],
}

import { cookies } from "next/headers"
import { NextResponse, type NextRequest } from "next/server"

import { GOOGLE_OAUTH_COOKIE as OAUTH_COOKIE, getGoogleConfig } from "@/features/auth/google"
import { safeNextPath } from "@/features/auth/session"
import { env, siteUrl } from "@/lib/env"
import { buildAuthorizationUrl, createAuthRequest } from "@/lib/integrations/google/oauth"

export const dynamic = "force-dynamic"

// Paso 1: redirige a Google guardando state/nonce/PKCE en una cookie HTTP-only de 10 minutos.
export async function GET(request: NextRequest) {
  const config = getGoogleConfig()
  if (!config) return NextResponse.redirect(new URL("/login?error=google_no_configurado", siteUrl()))

  const auth = createAuthRequest()
  const next = safeNextPath(request.nextUrl.searchParams.get("next"))
  const loginHint = request.nextUrl.searchParams.get("email") ?? undefined

  ;(await cookies()).set(OAUTH_COOKIE, JSON.stringify({ state: auth.state, nonce: auth.nonce, verifier: auth.codeVerifier, next }), {
    httpOnly: true,
    secure: env().NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 600,
  })

  return NextResponse.redirect(buildAuthorizationUrl(config, { ...auth, loginHint }))
}

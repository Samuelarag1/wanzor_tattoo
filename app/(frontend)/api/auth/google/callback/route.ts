import { cookies } from "next/headers"
import { NextResponse, type NextRequest } from "next/server"

import { GOOGLE_OAUTH_COOKIE as OAUTH_COOKIE, GoogleSignInError, getGoogleConfig, resolveStudentForGoogle } from "@/features/auth/google"
import { safeNextPath, startStudentSession } from "@/features/auth/session"
import { siteUrl } from "@/lib/env"
import { exchangeCodeForProfile } from "@/lib/integrations/google/oauth"
import { getPayloadClient } from "@/lib/payload"

export const dynamic = "force-dynamic"

const toLogin = (error: string) => NextResponse.redirect(new URL(`/login?error=${error}`, siteUrl()))

// Paso 2: Google vuelve con ?code&state. Se valida el state contra la cookie,
// se canjea el code (con PKCE), se verifica el ID token y se abre la sesión.
export async function GET(request: NextRequest) {
  const cookieStore = await cookies()
  const raw = cookieStore.get(OAUTH_COOKIE)?.value
  cookieStore.delete({ name: OAUTH_COOKIE, path: "/api/auth/google" })

  const params = request.nextUrl.searchParams
  if (params.get("error")) return toLogin("google_cancelado")

  const config = getGoogleConfig()
  if (!config) return toLogin("google_no_configurado")

  let saved: { state: string; nonce: string; verifier: string; next: string }
  try {
    saved = JSON.parse(raw ?? "")
  } catch {
    return toLogin("google_sesion_vencida")
  }
  const code = params.get("code")
  if (!code || !saved.state || params.get("state") !== saved.state) return toLogin("google_sesion_vencida")

  try {
    const profile = await exchangeCodeForProfile(config, { code, codeVerifier: saved.verifier, nonce: saved.nonce })
    const studentId = await resolveStudentForGoogle(profile)
    await startStudentSession(studentId)
  } catch (error) {
    if (error instanceof GoogleSignInError) {
      return toLogin(error.code === "email_not_verified" ? "google_email_no_verificado" : "google_cuenta_en_uso")
    }
    ;(await getPayloadClient()).logger.error({ err: error, msg: "Falló el ingreso con Google" })
    return toLogin("google_error")
  }

  return NextResponse.redirect(new URL(safeNextPath(saved.next), siteUrl()))
}

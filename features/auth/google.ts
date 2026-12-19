import "server-only"
import { randomBytes } from "crypto"

import { env, siteUrl } from "@/lib/env"
import type { GoogleConfig, GoogleProfile } from "@/lib/integrations/google/oauth"
import { getPayloadClient } from "@/lib/payload"

/** Cookie temporal con state/nonce/PKCE del flujo OAuth (solo en /api/auth/google). */
export const GOOGLE_OAUTH_COOKIE = "wz_google_oauth"

export function getGoogleConfig(): GoogleConfig | null {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env()
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return null
  return { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, redirectUri: `${siteUrl()}/api/auth/google/callback` }
}

export class GoogleSignInError extends Error {
  constructor(public code: "email_not_verified" | "account_conflict") {
    super(code)
  }
}

/**
 * Resuelve qué alumno corresponde a una cuenta de Google:
 * 1) ya vinculada (por `sub`), 2) mismo email verificado (p. ej. compró como
 * invitado) → se vincula, 3) nadie → se crea un alumno registrado, sin cursos.
 * Solo se confía en el email si Google lo marca como verificado.
 */
export async function resolveStudentForGoogle(profile: GoogleProfile): Promise<string> {
  if (!profile.emailVerified) throw new GoogleSignInError("email_not_verified")
  const payload = await getPayloadClient()
  const now = new Date().toISOString()

  const bySub = await payload.find({
    collection: "students",
    where: { googleSub: { equals: profile.sub } },
    limit: 1,
    depth: 0,
  })
  const linked = bySub.docs[0]
  if (linked) {
    await payload.update({
      collection: "students",
      id: linked.id,
      data: { lastLoginAt: now, activatedAt: linked.activatedAt ?? now },
    })
    return linked.id
  }

  const byEmail = await payload.find({
    collection: "students",
    where: { email: { equals: profile.email } },
    limit: 1,
    depth: 0,
  })
  const existing = byEmail.docs[0]
  if (existing) {
    // El email ya está vinculado a OTRA cuenta de Google: no se pisa.
    if (existing.googleSub && existing.googleSub !== profile.sub) throw new GoogleSignInError("account_conflict")
    await payload.update({
      collection: "students",
      id: existing.id,
      data: {
        googleSub: profile.sub,
        name: existing.name || profile.name || undefined,
        avatarUrl: profile.picture ?? undefined,
        lastLoginAt: now,
        activatedAt: existing.activatedAt ?? now,
      },
    })
    return existing.id
  }

  const created = await payload.create({
    collection: "students",
    data: {
      email: profile.email,
      name: profile.name ?? profile.email.split("@")[0],
      googleSub: profile.sub,
      avatarUrl: profile.picture ?? undefined,
      // Contraseña aleatoria que nadie conoce: puede crear una propia con "recuperar contraseña".
      password: randomBytes(32).toString("base64url"),
      activatedAt: now,
      lastLoginAt: now,
    },
  })
  return created.id
}

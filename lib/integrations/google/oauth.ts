import { createHash, randomBytes } from "crypto"
import { createRemoteJWKSet, jwtVerify } from "jose"

// Google OAuth 2.0 / OpenID Connect, flujo Authorization Code + PKCE.
// Cliente fino: no conoce Payload ni alumnos (eso está en features/auth/google.ts).

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
const TOKEN_URL = "https://oauth2.googleapis.com/token"
const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"))
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"]

export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string }

const base64url = (buffer: Buffer) => buffer.toString("base64url")

/** state (anti-CSRF), nonce (anti-replay del ID token) y verificador PKCE. */
export function createAuthRequest() {
  const codeVerifier = base64url(randomBytes(32))
  return {
    state: base64url(randomBytes(24)),
    nonce: base64url(randomBytes(24)),
    codeVerifier,
    codeChallenge: base64url(createHash("sha256").update(codeVerifier).digest()),
  }
}

export function buildAuthorizationUrl(
  config: GoogleConfig,
  { state, nonce, codeChallenge, loginHint }: { state: string; nonce: string; codeChallenge: string; loginHint?: string },
) {
  const url = new URL(AUTHORIZE_URL)
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
    ...(loginHint ? { login_hint: loginHint } : {}),
  }).toString()
  return url.toString()
}

export type GoogleProfile = {
  sub: string
  email: string
  emailVerified: boolean
  name: string | null
  picture: string | null
}

export async function exchangeCodeForProfile(
  config: GoogleConfig,
  { code, codeVerifier, nonce }: { code: string; codeVerifier: string; nonce: string },
): Promise<GoogleProfile> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
      code_verifier: codeVerifier,
    }),
    cache: "no-store",
  })
  const body = (await response.json().catch(() => null)) as { id_token?: string; error?: string } | null
  if (!response.ok || !body?.id_token) throw new Error(`Google token endpoint: ${body?.error ?? response.status}`)

  // Aunque el token llega directo de Google por TLS, se verifica firma, emisor, audiencia, vencimiento y nonce.
  const { payload } = await jwtVerify(body.id_token, JWKS, { issuer: ISSUERS, audience: config.clientId })
  if (payload.nonce !== nonce) throw new Error("Google ID token: nonce inválido")
  if (typeof payload.sub !== "string" || typeof payload.email !== "string") throw new Error("Google ID token sin sub/email")

  return {
    sub: payload.sub,
    email: payload.email.toLowerCase(),
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === "string" ? payload.name : null,
    picture: typeof payload.picture === "string" ? payload.picture : null,
  }
}

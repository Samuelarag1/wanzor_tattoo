import { SignJWT, importJWK, type JWK } from "jose"

// Cliente fino de Cloudflare Stream: sin Payload ni reglas de negocio.
// Lo usan el hook de `video-assets` (sincronizar estado) y el aula (firmar tokens).
// No importa `server-only` porque también lo carga el CLI de Payload; igual
// nunca se importa desde un Client Component.

export type StreamConfig = {
  accountId: string
  apiToken: string
  customerCode: string
  signingKeyId: string
  signingKeyJwk: string
}

/** Devuelve la configuración solo si están TODAS las variables; si falta alguna, el aula usa el reproductor de desarrollo. */
export function getStreamConfig(): StreamConfig | null {
  const config = {
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? "",
    apiToken: process.env.CLOUDFLARE_STREAM_API_TOKEN ?? "",
    customerCode: process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE ?? "",
    signingKeyId: process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID ?? "",
    signingKeyJwk: process.env.CLOUDFLARE_STREAM_SIGNING_KEY_JWK ?? "",
  }
  return Object.values(config).every(Boolean) ? config : null
}

export type StreamVideoStatus = "pending" | "processing" | "ready" | "errored"

export type StreamVideoInfo = {
  uid: string
  status: StreamVideoStatus
  durationSeconds: number | null
  requireSignedURLs: boolean
  errorMessage: string | null
}

const API = "https://api.cloudflare.com/client/v4"

async function cfFetch<T>(config: StreamConfig, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}/accounts/${config.accountId}/stream${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${config.apiToken}`, "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  })
  const body = (await response.json().catch(() => null)) as { success?: boolean; result?: T; errors?: { message: string }[] } | null
  if (!response.ok || !body?.success || !body.result) {
    const detail = body?.errors?.map((error) => error.message).join("; ") || response.statusText
    throw new Error(`Cloudflare Stream ${response.status}: ${detail}`)
  }
  return body.result
}

type RawVideo = {
  uid: string
  readyToStream: boolean
  duration: number
  requireSignedURLs: boolean
  status?: { state?: string; errorReasonText?: string }
}

const mapStatus = (video: RawVideo): StreamVideoStatus => {
  if (video.status?.state === "error") return "errored"
  if (video.readyToStream) return "ready"
  if (video.status?.state === "pendingupload") return "pending"
  return "processing"
}

const toInfo = (video: RawVideo): StreamVideoInfo => ({
  uid: video.uid,
  status: mapStatus(video),
  durationSeconds: video.duration > 0 ? Math.round(video.duration) : null,
  requireSignedURLs: video.requireSignedURLs,
  errorMessage: video.status?.errorReasonText || null,
})

export async function getVideo(config: StreamConfig, uid: string): Promise<StreamVideoInfo> {
  return toInfo(await cfFetch<RawVideo>(config, `/${encodeURIComponent(uid)}`))
}

/**
 * Deja el video protegido: solo se reproduce con un token firmado y solo
 * embebido desde nuestros dominios. Cloudflare no ofrece descarga MP4 salvo
 * que se habilite explícitamente, y acá nunca se habilita.
 */
export async function protectVideo(config: StreamConfig, uid: string, allowedOrigins: string[]): Promise<StreamVideoInfo> {
  return toInfo(
    await cfFetch<RawVideo>(config, `/${encodeURIComponent(uid)}`, {
      method: "POST",
      body: JSON.stringify({ uid, requireSignedURLs: true, allowedOrigins }),
    }),
  )
}

let cachedKey: { kid: string; key: Awaited<ReturnType<typeof importJWK>> } | null = null

async function getSigningKey(config: StreamConfig) {
  if (cachedKey?.kid === config.signingKeyId) return cachedKey.key
  // Cloudflare entrega la clave como JWK codificado en base64 (POST /stream/keys).
  const jwk = JSON.parse(Buffer.from(config.signingKeyJwk, "base64").toString("utf8")) as JWK
  const key = await importJWK(jwk, "RS256")
  cachedKey = { kid: config.signingKeyId, key }
  return key
}

/**
 * Firma un token de reproducción localmente (sin llamar a la API). Vida corta:
 * alcanza para ver la lección completa, y no sirve para compartir el link.
 */
export async function signPlaybackToken(
  config: StreamConfig,
  uid: string,
  { ttlSeconds }: { ttlSeconds: number },
): Promise<{ token: string; expiresAt: Date }> {
  const now = Math.floor(Date.now() / 1000)
  const exp = now + ttlSeconds
  const token = await new SignJWT({ kid: config.signingKeyId, downloadable: false })
    .setProtectedHeader({ alg: "RS256", kid: config.signingKeyId })
    .setSubject(uid)
    .setNotBefore(now - 30)
    .setExpirationTime(exp)
    .sign(await getSigningKey(config))
  return { token, expiresAt: new Date(exp * 1000) }
}

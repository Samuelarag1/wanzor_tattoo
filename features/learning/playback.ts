import "server-only"

import { env } from "@/lib/env"
import { getStreamConfig, signPlaybackToken } from "@/lib/integrations/cloudflare-stream/client"
import { getPayloadClient } from "@/lib/payload"

export type PlaybackDTO =
  | { mode: "cloudflare"; token: string; customerCode: string; expiresAt: string }
  | { mode: "dev"; durationSeconds: number }
  | { mode: "unavailable"; reason: "processing" | "missing" }

/**
 * Decide cómo se reproduce un video. Se llama SOLO después de verificar la
 * inscripción (getLessonForStudent). El token firmado vive pocas horas y
 * no habilita descargas: no sirve para compartir el link.
 */
export async function getPlayback(videoAssetId: string | null, durationSeconds: number | null): Promise<PlaybackDTO> {
  const stream = getStreamConfig()

  if (!stream) {
    // Sin cuenta de Cloudflare configurada: reproductor simulado, solo fuera de producción.
    if (env().NODE_ENV !== "production") return { mode: "dev", durationSeconds: durationSeconds ?? 600 }
    return { mode: "unavailable", reason: "missing" }
  }
  if (!videoAssetId) return { mode: "unavailable", reason: "missing" }

  const payload = await getPayloadClient()
  const video = await payload.findByID({ collection: "video-assets", id: videoAssetId, depth: 0 }).catch(() => null)
  if (!video) return { mode: "unavailable", reason: "missing" }
  if (video.status !== "ready") return { mode: "unavailable", reason: "processing" }

  // Alcanza para ver la clase completa con pausas, sin quedar vigente días.
  const ttlSeconds = Math.max(2 * 60 * 60, (video.durationSeconds ?? 0) * 3)
  const { token, expiresAt } = await signPlaybackToken(stream, video.providerAssetId, { ttlSeconds })
  return { mode: "cloudflare", token, customerCode: stream.customerCode, expiresAt: expiresAt.toISOString() }
}

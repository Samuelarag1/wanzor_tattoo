import type { CollectionBeforeChangeHook, CollectionConfig } from "payload"

import { getStreamConfig, getVideo, protectVideo } from "../lib/integrations/cloudflare-stream/client"
import { staffOnly } from "./access/roles"

const allowedOrigins = () => {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? ""
  try {
    const { hostname } = new URL(site)
    // Cloudflare espera hostnames (sin protocolo). En desarrollo se suma localhost.
    return Array.from(new Set([hostname, hostname.replace(/^www\./, ""), "localhost"].filter(Boolean)))
  } catch {
    return ["localhost"]
  }
}

// Al guardar, si hay credenciales: protege el video en Cloudflare (URLs
// firmadas + orígenes permitidos) y trae estado y duración.
const syncWithCloudflare: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const config = getStreamConfig()
  const uid = typeof data.providerAssetId === "string" ? data.providerAssetId.trim() : ""
  if (!uid) return data
  data.providerAssetId = uid
  if (!config) {
    data.syncNote = "Sin credenciales de Cloudflare: no se sincronizó (modo desarrollo)."
    return data
  }
  const forceSync = data.resync === true || uid !== originalDoc?.providerAssetId || data.status !== "ready"
  data.resync = false
  if (!forceSync) return data
  try {
    const info = await protectVideo(config, uid, allowedOrigins()).catch(() => getVideo(config, uid))
    // Un video sin URL firmada se puede compartir: no se publica hasta que quede protegido.
    data.status = info.status === "ready" && !info.requireSignedURLs ? "errored" : info.status
    data.durationSeconds = info.durationSeconds ?? data.durationSeconds
    data.errorMessage = info.requireSignedURLs ? info.errorMessage : "Cloudflare no aplicó la protección. Volvé a guardar para reintentar."
    data.syncNote = info.requireSignedURLs ? "Protegido con URLs firmadas." : "Sin protección: no se muestra en el aula."
    data.lastSyncedAt = new Date().toISOString()
  } catch (error) {
    req.payload.logger.error({ err: error, msg: "No se pudo sincronizar el video con Cloudflare Stream" })
    data.status = "errored"
    data.errorMessage = error instanceof Error ? error.message : "Error desconocido"
  }
  return data
}

// Video alojado en Cloudflare Stream. Separado de la lección: su estado cambia
// de forma asíncrona, se puede reemplazar sin perder el progreso y aísla los
// IDs externos. Solo el staff lo ve; el alumno recibe un token firmado.
export const VideoAssets: CollectionConfig = {
  slug: "video-assets",
  labels: { singular: "Video", plural: "Videos" },
  admin: {
    useAsTitle: "title",
    group: "Contenido",
    defaultColumns: ["title", "status", "durationSeconds", "updatedAt"],
    description:
      "Subí el video en Cloudflare Stream y pegá acá su ID. Al guardar se protege (URL firmada, sin descarga) y se trae la duración.",
  },
  access: {
    read: staffOnly,
    create: staffOnly,
    update: staffOnly,
    delete: staffOnly,
  },
  hooks: { beforeChange: [syncWithCloudflare] },
  fields: [
    { name: "title", label: "Nombre interno", type: "text", required: true },
    {
      name: "provider",
      label: "Proveedor",
      type: "select",
      required: true,
      defaultValue: "cloudflare_stream",
      options: [{ label: "Cloudflare Stream", value: "cloudflare_stream" }],
      admin: { position: "sidebar", readOnly: true },
    },
    {
      name: "providerAssetId",
      label: "ID del video en Cloudflare",
      type: "text",
      required: true,
      unique: true,
      admin: { description: "El \"Video ID\" (UID) que muestra Cloudflare Stream." },
    },
    {
      name: "status",
      label: "Estado",
      type: "select",
      required: true,
      defaultValue: "processing",
      options: [
        { label: "Esperando subida", value: "pending" },
        { label: "Procesando", value: "processing" },
        { label: "Listo", value: "ready" },
        { label: "Error", value: "errored" },
      ],
      admin: { position: "sidebar" },
    },
    { name: "durationSeconds", label: "Duración (segundos)", type: "number", admin: { position: "sidebar", readOnly: true } },
    { name: "lastSyncedAt", label: "Última sincronización", type: "date", admin: { position: "sidebar", readOnly: true } },
    {
      name: "resync",
      label: "Volver a sincronizar al guardar",
      type: "checkbox",
      defaultValue: false,
      admin: { position: "sidebar" },
    },
    { name: "syncNote", label: "Nota", type: "text", admin: { readOnly: true } },
    { name: "errorMessage", label: "Error", type: "text", admin: { readOnly: true, condition: (data) => Boolean(data?.errorMessage) } },
  ],
}

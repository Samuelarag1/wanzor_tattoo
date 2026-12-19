import path from "path"
import { fileURLToPath } from "url"
import type { CollectionConfig } from "payload"

import { anyone, staffOnly } from "./access/roles"

const dirname = path.dirname(fileURLToPath(import.meta.url))

// Imágenes PÚBLICAS: portadas de cursos, fotos e imágenes del copy.
// Los PDFs pagos NO van acá (serían públicos): van a `lesson-resources`.
// Desarrollo: disco local (.uploads/). Producción: bucket de R2 (pendiente, ver docs/recap.md).
export const Media: CollectionConfig = {
  slug: "media",
  labels: { singular: "Imagen", plural: "Imágenes" },
  admin: { group: "Contenido", defaultColumns: ["filename", "alt", "updatedAt"] },
  access: {
    read: anyone,
    create: staffOnly,
    update: staffOnly,
    delete: staffOnly,
  },
  upload: {
    staticDir: path.resolve(dirname, "../.uploads/media"),
    // Sin SVG: puede llevar scripts y se serviría desde nuestro dominio.
    mimeTypes: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"],
  },
  fields: [{ name: "alt", label: "Texto alternativo", type: "text", required: true }],
}

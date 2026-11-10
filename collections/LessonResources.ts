import path from "path"
import { fileURLToPath } from "url"
import type { CollectionBeforeChangeHook, CollectionConfig } from "payload"

import { getPdfPageCount } from "../lib/pdf/render"
import { staffOnly } from "./access/roles"

const dirname = path.dirname(fileURLToPath(import.meta.url))

const countPages: CollectionBeforeChangeHook = async ({ data, req }) => {
  const file = req.file
  if (file?.data && file.mimetype === "application/pdf") {
    try {
      data.pageCount = await getPdfPageCount(new Uint8Array(file.data))
    } catch (error) {
      req.payload.logger.error({ err: error, msg: "No se pudo leer el PDF subido" })
      throw new Error("El archivo no es un PDF válido o está protegido con contraseña.")
    }
  }
  return data
}

// PDFs pagos. Lectura solo para staff: ni la API REST ni la URL del archivo
// (/api/lesson-resources/file/...) los entregan a un alumno. El alumno los
// lee en el aula como imágenes con marca de agua (app/(frontend)/api/aula/...).
// Desarrollo: disco local (.uploads/, fuera de /public). Producción: bucket PRIVADO de R2 (pendiente).
export const LessonResources: CollectionConfig = {
  slug: "lesson-resources",
  labels: { singular: "PDF de lección", plural: "PDFs de lecciones" },
  admin: {
    useAsTitle: "title",
    group: "Contenido",
    defaultColumns: ["title", "filename", "pageCount", "updatedAt"],
    description: "Se muestran en el aula como páginas con marca de agua. El archivo original no se puede descargar.",
  },
  access: {
    read: staffOnly,
    create: staffOnly,
    update: staffOnly,
    delete: staffOnly,
  },
  upload: {
    staticDir: path.resolve(dirname, "../.uploads/lesson-resources"),
    mimeTypes: ["application/pdf"],
  },
  hooks: { beforeChange: [countPages] },
  fields: [
    { name: "title", label: "Título", type: "text", required: true },
    { name: "pageCount", label: "Páginas", type: "number", admin: { readOnly: true } },
  ],
}

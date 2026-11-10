import type { CollectionBeforeChangeHook, CollectionConfig } from "payload"

import { isStaff, staffFieldOnly, staffOnly } from "./access/roles"
import { normalizeSlug, validateSlug } from "./hooks/normalize"

const relId = (value: unknown) =>
  value && typeof value === "object" && "id" in value ? (value as { id: string }).id : (value as string | undefined)

// `course` se copia del módulo para que el control de acceso y el progreso
// filtren por un solo campo indexado, sin pasar por `modules`.
const copyCourseFromModule: CollectionBeforeChangeHook = async ({ data, req }) => {
  const moduleId = relId(data.module)
  if (moduleId) {
    const courseModule = await req.payload.findByID({ collection: "modules", id: moduleId, depth: 0, req })
    data.course = relId(courseModule.course)
  }
  return data
}

// Si la lección tiene un video listo y no se cargó la duración a mano, se toma la del video.
const copyDurationFromVideo: CollectionBeforeChangeHook = async ({ data, req }) => {
  const videoId = relId(data.video)
  if (videoId && !data.durationSeconds) {
    const video = await req.payload.findByID({ collection: "video-assets", id: videoId, depth: 0, req })
    if (video.durationSeconds) data.durationSeconds = video.durationSeconds
  }
  return data
}

// Unidad de contenido. Título, tipo y duración son públicos (temario);
// el cuerpo, el video y los PDFs solo los entrega el servidor a un alumno
// inscripto (features/learning). La API REST nunca expone esos campos a no-staff.
export const Lessons: CollectionConfig = {
  slug: "lessons",
  labels: { singular: "Lección", plural: "Lecciones" },
  admin: {
    useAsTitle: "title",
    group: "Contenido",
    defaultColumns: ["title", "module", "kind", "sortOrder", "_status"],
  },
  versions: { drafts: true, maxPerDoc: 20 },
  access: {
    read: ({ req }) => (isStaff(req) ? true : { _status: { equals: "published" } }),
    create: staffOnly,
    update: staffOnly,
    delete: staffOnly,
    readVersions: staffOnly,
  },
  defaultSort: "sortOrder",
  indexes: [{ fields: ["course", "slug"], unique: true }, { fields: ["module", "sortOrder"] }],
  hooks: { beforeChange: [copyCourseFromModule, copyDurationFromVideo] },
  fields: [
    { name: "title", label: "Título", type: "text", required: true },
    {
      name: "slug",
      type: "text",
      required: true,
      validate: validateSlug,
      hooks: { beforeValidate: [normalizeSlug] },
      admin: { position: "sidebar", description: "Único dentro del curso. Parte de la URL del aula." },
    },
    {
      name: "module",
      label: "Módulo",
      type: "relationship",
      relationTo: "modules",
      required: true,
      admin: { position: "sidebar" },
    },
    {
      name: "course",
      label: "Curso",
      type: "relationship",
      relationTo: "courses",
      index: true,
      admin: { position: "sidebar", readOnly: true, description: "Se completa solo a partir del módulo." },
    },
    { name: "sortOrder", label: "Orden", type: "number", required: true, defaultValue: 0, admin: { position: "sidebar" } },
    {
      name: "kind",
      label: "Tipo",
      type: "select",
      required: true,
      defaultValue: "video",
      options: [
        { label: "Video", value: "video" },
        { label: "Texto", value: "text" },
        { label: "PDF (lectura en el sitio)", value: "pdf" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "durationSeconds",
      label: "Duración (segundos)",
      type: "number",
      min: 0,
      admin: { position: "sidebar", description: "Se toma del video si queda vacío." },
    },
    {
      name: "archivedAt",
      label: "Archivada",
      type: "date",
      admin: { position: "sidebar", description: "Sale del aula y del porcentaje, sin perder el progreso histórico." },
    },
    {
      name: "summary",
      label: "Sobre esta lección",
      type: "textarea",
      access: { read: staffFieldOnly },
    },
    {
      name: "body",
      label: "Contenido",
      type: "richText",
      access: { read: staffFieldOnly },
    },
    {
      name: "video",
      label: "Video (Cloudflare Stream)",
      type: "relationship",
      relationTo: "video-assets",
      access: { read: staffFieldOnly },
      admin: { condition: (_, sibling) => sibling?.kind === "video" },
    },
    {
      name: "documents",
      label: "PDFs (solo lectura, sin descarga)",
      type: "upload",
      relationTo: "lesson-resources",
      hasMany: true,
      access: { read: staffFieldOnly },
      admin: {
        description: "En una lección de tipo PDF, el primero es el contenido principal. El resto aparece como recursos.",
      },
    },
  ],
}

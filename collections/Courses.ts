import type { CollectionConfig, Field } from "payload"

import { isStaff, staffOnly } from "./access/roles"
import { normalizeSlug, validateSlug } from "./hooks/normalize"

const bulletList = (name: string, label: string): Field => ({
  name,
  label,
  type: "array",
  labels: { singular: "Punto", plural: "Puntos" },
  fields: [{ name: "text", label: "Texto", type: "textarea", required: true }],
})

// Lo que se CONSUME: cada nivel (Principiante, Intermedio, Profesional) es un curso.
// El copy de venta es público; el contenido protegido vive en Modules → Lessons.
// Antes se llamaba `levels` (ver docs/stack.md, "Decisiones").
export const Courses: CollectionConfig = {
  slug: "courses",
  labels: { singular: "Curso", plural: "Cursos" },
  admin: {
    useAsTitle: "title",
    group: "Contenido",
    defaultColumns: ["title", "slug", "sortOrder", "_status"],
  },
  versions: { drafts: true, maxPerDoc: 20 },
  access: {
    // El público ve solo lo publicado; el staff también los borradores.
    read: ({ req }) => (isStaff(req) ? true : { _status: { equals: "published" } }),
    create: staffOnly,
    update: staffOnly,
    delete: staffOnly,
    readVersions: staffOnly,
  },
  defaultSort: "sortOrder",
  fields: [
    { name: "title", label: "Título", type: "text", required: true },
    {
      name: "slug",
      type: "text",
      required: true,
      unique: true,
      index: true,
      validate: validateSlug,
      hooks: { beforeValidate: [normalizeSlug] },
      admin: { position: "sidebar", description: "Parte de la URL: /academia/<slug>. No cambiar una vez publicado." },
    },
    { name: "sortOrder", label: "Orden", type: "number", required: true, defaultValue: 0, admin: { position: "sidebar" } },
    {
      name: "icon",
      label: "Ícono",
      type: "select",
      defaultValue: "sparkles",
      options: [
        { label: "Destello (inicial)", value: "sparkles" },
        { label: "Llama (intermedio)", value: "flame" },
        { label: "Corona (avanzado)", value: "crown" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "archivedAt",
      label: "Archivado",
      type: "date",
      admin: {
        position: "sidebar",
        description: "Si tiene fecha, sale del catálogo pero los alumnos inscriptos conservan el acceso.",
      },
    },
    { name: "tagline", label: "Bajada", type: "text" },
    { name: "summary", label: "Resumen (tarjetas)", type: "textarea" },
    { name: "coverImage", label: "Portada", type: "upload", relationTo: "media" },
    {
      name: "coverPosition",
      label: "Encuadre de la portada",
      type: "text",
      defaultValue: "50% 35%",
      admin: { description: "Posición CSS del recorte (object-position), ej. 50% 35%." },
    },
    {
      type: "collapsible",
      label: "Copy de venta",
      fields: [
        bulletList("outcomes", "Qué vas a conseguir"),
        bulletList("audience", "Para quién es"),
        bulletList("includes", "Qué incluye"),
        bulletList("howItWorks", "Cómo funciona"),
        {
          name: "faq",
          label: "Preguntas frecuentes",
          type: "array",
          fields: [
            { name: "question", label: "Pregunta", type: "text", required: true },
            { name: "answer", label: "Respuesta", type: "textarea", required: true },
          ],
        },
      ],
    },
  ],
}

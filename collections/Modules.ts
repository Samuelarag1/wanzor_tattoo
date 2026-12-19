import type { CollectionConfig } from "payload"

import { anyone, staffOnly } from "./access/roles"

// Agrupa y ordena las lecciones de un curso. Los títulos de módulos son
// públicos (se muestran en el temario de venta); el contenido no.
export const Modules: CollectionConfig = {
  slug: "modules",
  labels: { singular: "Módulo", plural: "Módulos" },
  admin: {
    useAsTitle: "title",
    group: "Contenido",
    defaultColumns: ["title", "course", "sortOrder"],
  },
  access: {
    read: anyone,
    create: staffOnly,
    update: staffOnly,
    delete: staffOnly,
  },
  defaultSort: "sortOrder",
  indexes: [{ fields: ["course", "sortOrder"] }],
  fields: [
    { name: "title", label: "Título", type: "text", required: true },
    {
      name: "course",
      label: "Curso",
      type: "relationship",
      relationTo: "courses",
      required: true,
      index: true,
    },
    { name: "sortOrder", label: "Orden", type: "number", required: true, defaultValue: 0 },
    {
      name: "lessons",
      label: "Lecciones",
      type: "join",
      collection: "lessons",
      on: "module",
      defaultSort: "sortOrder",
      admin: { allowCreate: true },
    },
  ],
}

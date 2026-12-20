import type { CollectionConfig } from "payload"

import { anyone, staffOnly } from "./access/roles"
import { normalizeSlug, validateSlug } from "./hooks/normalize"

// Lo que se VENDE, desacoplado del contenido. Un producto otorga uno o más
// cursos: "Academia Completa" es un bundle que otorga los tres niveles.
export const Products: CollectionConfig = {
  slug: "products",
  labels: { singular: "Producto", plural: "Productos" },
  admin: {
    useAsTitle: "title",
    group: "Alumnos y ventas",
    defaultColumns: ["title", "type", "priceCents", "currency", "isActive"],
  },
  access: {
    read: anyone,
    create: staffOnly,
    update: staffOnly,
    delete: staffOnly,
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
      admin: { description: "URL del checkout: /checkout/<slug>." },
    },
    {
      name: "type",
      label: "Tipo",
      type: "select",
      required: true,
      defaultValue: "single",
      options: [
        { label: "Curso individual", value: "single" },
        { label: "Combo (bundle)", value: "bundle" },
      ],
    },
    {
      name: "courses",
      label: "Cursos que otorga",
      type: "relationship",
      relationTo: "courses",
      hasMany: true,
      required: true,
    },
    {
      name: "priceCents",
      label: "Precio (en centavos)",
      type: "number",
      min: 0,
      validate: (value: number | null | undefined) =>
        value == null || (Number.isSafeInteger(value) && value >= 0) ? true : "Tiene que ser un entero, en centavos.",
      admin: {
        description: "Entero, en centavos: ARS 150.000 = 15000000. Vacío = \"Próximamente\" y no se puede comprar.",
      },
    },
    {
      name: "currency",
      label: "Moneda",
      type: "select",
      required: true,
      defaultValue: "ARS",
      options: [
        { label: "ARS", value: "ARS" },
        { label: "USD", value: "USD" },
      ],
    },
    { name: "isActive", label: "A la venta", type: "checkbox", defaultValue: true, admin: { position: "sidebar" } },
    { name: "featured", label: "Destacado", type: "checkbox", defaultValue: false, admin: { position: "sidebar" } },
    { name: "sortOrder", label: "Orden", type: "number", defaultValue: 0, admin: { position: "sidebar" } },
  ],
}

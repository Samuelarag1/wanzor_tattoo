import type { CollectionConfig } from "payload"

import { adminFieldOnly, adminOnly, isAdmin, isStaff, staffOnly } from "./access/roles"

// Staff de la plataforma (panel /admin). Separada de Students: esta colección
// nunca representa alumnos ni participa del control de acceso por compra.
export const Users: CollectionConfig = {
  slug: "users",
  labels: { singular: "Miembro del staff", plural: "Staff" },
  admin: {
    useAsTitle: "email",
    group: "Administración",
    defaultColumns: ["name", "email", "role"],
  },
  auth: {
    tokenExpiration: 60 * 60 * 8, // 8 h
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
  },
  access: {
    admin: ({ req }) => isStaff(req),
    read: staffOnly,
    create: adminOnly,
    update: ({ req }) => (isAdmin(req) ? true : isStaff(req) ? { id: { equals: req.user?.id } } : false),
    delete: adminOnly,
  },
  hooks: {
    beforeChange: [
      // El primer usuario que se crea (pantalla "crear primer usuario" del
      // /admin o el seed) es siempre admin, para no quedar sin nadie que gestione.
      async ({ data, operation, req }) => {
        if (operation !== "create") return data
        const { totalDocs } = await req.payload.count({ collection: "users", req })
        if (totalDocs === 0) data.role = "admin"
        return data
      },
    ],
  },
  fields: [
    { name: "name", label: "Nombre", type: "text", required: true },
    {
      name: "role",
      label: "Rol",
      type: "select",
      required: true,
      defaultValue: "editor",
      saveToJWT: true,
      options: [
        { label: "Administrador", value: "admin" },
        { label: "Editor de contenido", value: "editor" },
      ],
      access: { update: adminFieldOnly },
      admin: { description: "Editor: gestiona cursos y lecciones. Administrador: además alumnos, ventas y staff." },
    },
  ],
}

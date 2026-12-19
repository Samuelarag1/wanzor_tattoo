import type { CollectionBeforeChangeHook, CollectionConfig } from "payload"

import { adminOnly, isStaff, serverFieldOnly, staffOrOwnStudent } from "./access/roles"

// Un alta hecha a mano desde el /admin queda registrada como tal.
const markManualGrant: CollectionBeforeChangeHook = ({ data, operation, req }) => {
  if (operation === "create" && isStaff(req)) {
    data.source = "admin_grant"
    data.grantedBy = req.user?.id
  }
  if (operation === "create") data.grantedAt = data.grantedAt ?? new Date().toISOString()
  if (data.status === "revoked") data.revokedAt = data.revokedAt ?? new Date().toISOString()
  if (data.status === "active") data.revokedAt = null
  return data
}

// FUENTE DE VERDAD DEL ACCESO: "el alumno X puede acceder al curso Y".
// Todo control de acceso al contenido consulta solo esta colección
// (features/enrollment/access.ts). Único por (alumno, curso): imposible duplicar.
export const Enrollments: CollectionConfig = {
  slug: "enrollments",
  labels: { singular: "Inscripción", plural: "Inscripciones" },
  admin: {
    useAsTitle: "id",
    group: "Alumnos y ventas",
    defaultColumns: ["student", "course", "status", "source", "grantedAt"],
    description: "Para dar acceso a mano, creá una inscripción activa. Para quitarlo, cambiá el estado a Revocada.",
  },
  access: {
    read: staffOrOwnStudent("student"),
    create: adminOnly,
    update: adminOnly,
    delete: adminOnly,
  },
  indexes: [{ fields: ["student", "course"], unique: true }, { fields: ["course", "status"] }],
  hooks: { beforeChange: [markManualGrant] },
  fields: [
    { name: "student", label: "Alumno", type: "relationship", relationTo: "students", required: true },
    { name: "course", label: "Curso", type: "relationship", relationTo: "courses", required: true },
    {
      name: "status",
      label: "Estado",
      type: "select",
      required: true,
      defaultValue: "active",
      options: [
        { label: "Activa", value: "active" },
        { label: "Revocada", value: "revoked" },
      ],
    },
    {
      name: "source",
      label: "Origen",
      type: "select",
      required: true,
      defaultValue: "admin_grant",
      options: [
        { label: "Compra", value: "purchase" },
        { label: "Alta manual", value: "admin_grant" },
      ],
      access: serverFieldOnly,
      admin: { readOnly: true },
    },
    { name: "order", label: "Orden", type: "relationship", relationTo: "orders", access: serverFieldOnly, admin: { readOnly: true } },
    { name: "grantedBy", label: "Otorgada por", type: "relationship", relationTo: "users", access: serverFieldOnly, admin: { readOnly: true } },
    { name: "grantedAt", label: "Otorgada", type: "date", access: serverFieldOnly, admin: { readOnly: true, date: { pickerAppearance: "dayAndTime" } } },
    {
      name: "expiresAt",
      label: "Vence",
      type: "date",
      admin: { description: "Vacío = acceso de por vida (supuesto actual, a definir con el negocio)." },
    },
    { name: "revokedAt", label: "Revocada", type: "date", access: serverFieldOnly, admin: { readOnly: true } },
    { name: "revokeReason", label: "Motivo de la revocación", type: "text" },
    { name: "completedAt", label: "Curso completado", type: "date", access: serverFieldOnly, admin: { readOnly: true } },
  ],
}

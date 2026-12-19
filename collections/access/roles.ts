import type { Access, FieldAccess, PayloadRequest } from "payload"

// Helpers de autorización puros (sin consultas). Las colecciones los combinan.
// Regla general: la API REST y el /admin respetan estas funciones; la Local
// API las ignora salvo que se le pase `overrideAccess: false` (ver docs/buenas-practicas.md).

export const isStaff = (req: PayloadRequest) => req.user?.collection === "users"

export const isAdmin = (req: PayloadRequest) =>
  req.user?.collection === "users" && req.user.role === "admin"

export const isStudent = (req: PayloadRequest) => req.user?.collection === "students"

export const anyone: Access = () => true
export const nobody: Access = () => false
export const staffOnly: Access = ({ req }) => isStaff(req)
export const adminOnly: Access = ({ req }) => isAdmin(req)

/** Staff ve todo; un alumno solo los documentos cuyo campo `field` lo apunta a él. */
export const staffOrOwnStudent =
  (field: string): Access =>
  ({ req }) => {
    if (isStaff(req)) return true
    if (isStudent(req) && req.user) return { [field]: { equals: req.user.id } }
    return false
  }

export const staffFieldOnly: FieldAccess = ({ req }) => isStaff(req)
/**
 * Campos que solo escribe el servidor (Local API). `admin.readOnly` es apenas
 * visual: sin esto, la API REST los deja modificar.
 */
export const serverFieldOnly: { create: FieldAccess; update: FieldAccess } = { create: () => false, update: () => false }
export const adminFieldOnly: FieldAccess = ({ req }) => isAdmin(req)

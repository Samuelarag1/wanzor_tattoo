import type { CollectionConfig } from "payload"

import { adminOnly, isStaff, isStudent, serverFieldOnly, staffFieldOnly } from "./access/roles"
import { normalizeEmail } from "./hooks/normalize"

// Cuentas de alumnos. Se crean de tres formas, siempre desde el servidor:
// 1) al aprobarse un pago (checkout como invitado), 2) al ingresar con Google
// por primera vez, 3) a mano desde /admin. No hay auto-registro por la API.
// Qué cursos tiene NO vive acá: se deriva de `enrollments`.
export const Students: CollectionConfig = {
  slug: "students",
  labels: { singular: "Alumno", plural: "Alumnos" },
  admin: {
    useAsTitle: "email",
    group: "Alumnos y ventas",
    defaultColumns: ["email", "name", "activatedAt", "lastLoginAt"],
  },
  auth: {
    tokenExpiration: 60 * 60 * 24 * 7, // 7 días
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
    // El token de "recuperar contraseña" también se usa para activar la
    // cuenta creada por una compra: 48 h para que el email no venza enseguida.
    forgotPassword: { expiration: 1000 * 60 * 60 * 48 },
    cookies: { sameSite: "Lax", secure: process.env.NODE_ENV === "production" },
  },
  access: {
    // Ningún alumno entra al /admin (además `admin.user` es `users`).
    admin: () => false,
    read: ({ req }) => (isStaff(req) ? true : isStudent(req) ? { id: { equals: req.user?.id } } : false),
    // Email y contraseña definen de quién es la cuenta: ni el propio alumno (podría
    // quedarse con el email de otra persona y recibir sus compras) ni un editor
    // (podría entrar como cualquier alumno) los cambian por la API.
    update: adminOnly,
    create: adminOnly,
    delete: adminOnly,
  },
  endpoints: [
    // Payload deja registrar al PRIMER usuario de cada colección sin autenticar.
    // Para el staff es la pantalla inicial del /admin; para alumnos no corresponde.
    { path: "/first-register", method: "post", handler: () => Response.json({ errors: [{ message: "No disponible" }] }, { status: 404 }) },
  ],
  fields: [
    {
      name: "email",
      type: "email",
      required: true,
      unique: true,
      hooks: { beforeValidate: [normalizeEmail] },
    },
    { name: "name", label: "Nombre", type: "text" },
    {
      name: "googleSub",
      label: "ID de Google",
      type: "text",
      unique: true,
      index: true,
      access: { read: staffFieldOnly, ...serverFieldOnly },
      admin: { readOnly: true, description: "Se completa al ingresar con Google. Identifica la cuenta de Google vinculada." },
    },
    {
      name: "avatarUrl",
      type: "text",
      access: serverFieldOnly,
      admin: { hidden: true },
    },
    {
      name: "activatedAt",
      label: "Cuenta activada",
      type: "date",
      access: serverFieldOnly,
      admin: {
        readOnly: true,
        date: { pickerAppearance: "dayAndTime" },
        description: "Primera vez que definió su contraseña o ingresó con Google. Vacío: pagó pero nunca entró.",
      },
    },
    {
      name: "lastLoginAt",
      label: "Último ingreso",
      type: "date",
      access: serverFieldOnly,
      admin: { readOnly: true, date: { pickerAppearance: "dayAndTime" } },
    },
  ],
}

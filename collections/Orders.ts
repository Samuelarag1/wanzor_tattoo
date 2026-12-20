import type { CollectionConfig } from "payload"

import { nobody, staffOnly } from "./access/roles"
import { normalizeEmail } from "./hooks/normalize"

// Intención de compra: quién compra qué y por cuánto. Se crea ANTES de ir al
// proveedor de pago y su `id` viaja como referencia externa. El acceso NO se
// decide acá sino en `enrollments` (lo crea features/checkout/fulfillment).
export const Orders: CollectionConfig = {
  slug: "orders",
  labels: { singular: "Orden", plural: "Órdenes" },
  admin: {
    useAsTitle: "email",
    group: "Alumnos y ventas",
    defaultColumns: ["email", "product", "status", "amountCents", "createdAt"],
  },
  access: {
    read: staffOnly,
    // Solo el servidor crea y actualiza órdenes (Local API): el estado se deriva
    // de los pagos. Cambiarlo a mano no daría ni quitaría acceso y dejaría la orden
    // contradiciendo al cobro. Para dar o quitar acceso a mano: Inscripciones.
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  indexes: [{ fields: ["provider", "providerCheckoutId"], unique: true }, { fields: ["status", "createdAt"] }],
  fields: [
    {
      name: "email",
      type: "email",
      required: true,
      index: true,
      hooks: { beforeValidate: [normalizeEmail] },
    },
    { name: "buyerName", label: "Nombre del comprador", type: "text", required: true },
    { name: "student", label: "Alumno", type: "relationship", relationTo: "students", index: true },
    { name: "product", label: "Producto", type: "relationship", relationTo: "products", required: true },
    {
      name: "snapshot",
      label: "Detalle congelado al comprar",
      type: "json",
      required: true,
      admin: { readOnly: true },
    },
    { name: "amountCents", label: "Monto (centavos)", type: "number", required: true, min: 0, admin: { readOnly: true } },
    {
      name: "currency",
      label: "Moneda",
      type: "select",
      required: true,
      options: ["ARS", "USD"],
      admin: { readOnly: true },
    },
    {
      name: "status",
      label: "Estado",
      type: "select",
      required: true,
      defaultValue: "pending",
      index: true,
      options: [
        { label: "Pendiente de pago", value: "pending" },
        { label: "Pagada", value: "paid" },
        { label: "Rechazada", value: "failed" },
        { label: "Vencida", value: "expired" },
        { label: "Reembolsada", value: "refunded" },
        { label: "Requiere revisión", value: "needs_review" },
      ],
    },
    {
      name: "provider",
      label: "Proveedor de pago",
      type: "select",
      required: true,
      options: [
        { label: "Simulador (desarrollo)", value: "dev" },
        { label: "Mercado Pago", value: "mercadopago" },
      ],
      admin: { readOnly: true },
    },
    { name: "providerCheckoutId", label: "ID de checkout del proveedor", type: "text", admin: { readOnly: true } },
    { name: "paidAt", label: "Pagada", type: "date", admin: { readOnly: true, date: { pickerAppearance: "dayAndTime" } } },
    { name: "fulfilledAt", label: "Acceso otorgado", type: "date", admin: { readOnly: true, date: { pickerAppearance: "dayAndTime" } } },
    {
      name: "accessEmailSentAt",
      label: "Email de acceso enviado",
      type: "date",
      admin: { readOnly: true, date: { pickerAppearance: "dayAndTime" } },
    },
  ],
}

import type { CollectionConfig } from "payload"

import { nobody, staffOnly } from "./access/roles"

// Cada transacción que informa el proveedor. Una orden puede tener varias
// (rechazo + aprobación, aprobación + reembolso). El único compuesto
// (provider, providerPaymentId) hace idempotente el procesamiento de webhooks.
export const Payments: CollectionConfig = {
  slug: "payments",
  labels: { singular: "Pago", plural: "Pagos" },
  admin: {
    useAsTitle: "providerPaymentId",
    group: "Alumnos y ventas",
    defaultColumns: ["providerPaymentId", "order", "status", "amountCents", "createdAt"],
  },
  access: {
    read: staffOnly,
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  indexes: [{ fields: ["provider", "providerPaymentId"], unique: true }],
  fields: [
    { name: "order", label: "Orden", type: "relationship", relationTo: "orders", required: true, index: true },
    {
      name: "provider",
      label: "Proveedor",
      type: "select",
      required: true,
      options: [
        { label: "Simulador (desarrollo)", value: "dev" },
        { label: "Mercado Pago", value: "mercadopago" },
      ],
    },
    { name: "providerPaymentId", label: "ID del pago en el proveedor", type: "text", required: true },
    {
      name: "status",
      label: "Estado",
      type: "select",
      required: true,
      options: ["pending", "in_process", "approved", "rejected", "cancelled", "refunded", "charged_back"],
    },
    { name: "statusDetail", label: "Detalle", type: "text" },
    { name: "amountCents", label: "Monto (centavos)", type: "number", required: true },
    { name: "currency", label: "Moneda", type: "text", required: true },
    { name: "method", label: "Medio de pago", type: "text" },
    { name: "payerEmail", label: "Email del pagador", type: "text" },
    { name: "approvedAt", label: "Aprobado", type: "date" },
    { name: "raw", label: "Respuesta del proveedor (saneada)", type: "json" },
  ],
}

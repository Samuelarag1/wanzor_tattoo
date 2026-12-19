"use server"

import { randomUUID } from "crypto"
import { notFound, redirect } from "next/navigation"
import { z } from "zod"

import type { FormState } from "@/features/auth/actions"
import { getStudent } from "@/features/auth/session"
import { getProductBySlug } from "@/features/catalog/queries"
import { getActiveCourseIds } from "@/features/enrollment/access"
import { isDevPayments } from "@/lib/env"
import { getPayloadClient } from "@/lib/payload"

import { processProviderPayment } from "./fulfillment"
import { findOrder, type OrderSnapshot } from "./queries"

const checkoutSchema = z.object({
  name: z.string().trim().min(2, "Ingresá tu nombre").max(120),
  email: z.string().trim().toLowerCase().email("Ingresá un email válido"),
})

/**
 * Crea la orden con el precio y los cursos leídos de la BASE (nunca del
 * formulario) y manda al comprador a pagar. La cuenta y el acceso los crea
 * el cumplimiento cuando el proveedor confirma el pago.
 */
export async function createCheckoutAction(productSlug: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = checkoutSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const product = await getProductBySlug(productSlug)
  if (!product) return { ok: false, error: "El producto no existe." }
  if (!product.isPurchasable || product.priceCents == null) {
    return { ok: false, error: "Este producto todavía no está a la venta." }
  }

  const payload = await getPayloadClient()
  if (!isDevPayments()) {
    // Mercado Pago Checkout Pro: se integra cuando existan las credenciales
    // (preferencia con external_reference = order.id + webhook verificado).
    // Se corta ANTES de crear la orden, para no dejar órdenes que nadie puede pagar.
    payload.logger.error("PAYMENT_PROVIDER=mercadopago todavía no está implementado")
    return { ok: false, error: "El pago con Mercado Pago todavía no está habilitado." }
  }

  const student = await getStudent()
  if (student) {
    const active = await getActiveCourseIds(student.id)
    if (product.courses.every((course) => active.has(course.id))) {
      return { ok: false, error: "Ya tenés acceso a este contenido. Entrá a Mi Academia." }
    }
  }
  const snapshot: OrderSnapshot = {
    productTitle: product.title,
    productSlug: product.slug,
    courseIds: product.courses.map((course) => course.id),
    priceCents: product.priceCents,
    currency: product.currency,
  }

  const order = await payload.create({
    collection: "orders",
    data: {
      // Si ya tiene sesión, la compra va a SU cuenta aunque escriba otro email.
      email: student?.email ?? parsed.data.email,
      buyerName: parsed.data.name,
      student: student?.id,
      product: product.id,
      snapshot,
      amountCents: product.priceCents,
      currency: product.currency,
      status: "pending",
      provider: "dev",
    },
  })

  redirect(`/checkout/simulador/${order.id}`)
}

/** SOLO desarrollo: simula la confirmación del proveedor y ejecuta el mismo cumplimiento que el webhook real. */
export async function simulatePaymentAction(orderId: string, outcome: "approved" | "rejected") {
  if (!isDevPayments()) notFound()
  if (outcome !== "approved" && outcome !== "rejected") notFound()
  const order = await findOrder(orderId)
  if (!order || order.provider !== "dev") notFound()

  await processProviderPayment({
    provider: "dev",
    providerPaymentId: `dev_${randomUUID()}`,
    orderId: order.id,
    status: outcome,
    statusDetail: outcome === "approved" ? "accredited" : "cc_rejected_other_reason",
    amountCents: order.amountCents,
    currency: order.currency,
    method: "simulador",
    payerEmail: order.email,
    approvedAt: outcome === "approved" ? new Date().toISOString() : undefined,
  })
  redirect(`/checkout/resultado?orden=${order.id}`)
}

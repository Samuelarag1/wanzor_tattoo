import "server-only"
import { randomBytes } from "crypto"
import { commitTransaction, createLocalReq, initTransaction, killTransaction, type PayloadRequest } from "payload"

import { sendAccessEmail } from "@/features/notifications/emails"
import { getPayloadClient } from "@/lib/payload"
import type { Order, Payment } from "@/payload-types"

// Cumplimiento de órdenes. Lo llama el webhook del proveedor (o el simulador
// en desarrollo) DESPUÉS de verificar el pago contra el proveedor: nunca la
// vuelta del navegador. Cada paso es idempotente y todo corre en una
// transacción, así que un reintento o una notificación duplicada no duplica nada.

export type ProviderPayment = {
  provider: Payment["provider"]
  providerPaymentId: string
  orderId: string
  status: Payment["status"]
  statusDetail?: string
  amountCents: number
  currency: string
  method?: string
  payerEmail?: string
  approvedAt?: string
  raw?: Record<string, unknown>
}

export type OrderSnapshot = { productTitle: string; productSlug: string; courseIds: string[]; priceCents: number; currency: string }

const relId = (value: string | { id: string } | null | undefined) => (value && typeof value === "object" ? value.id : value) ?? null

/** Registra (o actualiza) el pago y aplica su efecto sobre la orden. */
export async function processProviderPayment(input: ProviderPayment): Promise<{ order: Order; fulfilled: boolean }> {
  const payload = await getPayloadClient()
  const req = await createLocalReq({}, payload)
  const shouldCommit = await initTransaction(req)
  let fulfilled = false
  let order: Order
  try {
    order = await payload.findByID({ collection: "orders", id: input.orderId, depth: 0, req })
    await upsertPayment(req, input)

    if (input.status === "approved") {
      const snapshot = order.snapshot as OrderSnapshot
      const amountMatches = input.amountCents === order.amountCents && input.currency === order.currency
      if (!amountMatches) {
        order = await payload.update({ collection: "orders", id: order.id, data: { status: "needs_review" }, req })
      } else {
        const result = await fulfillOrder(req, order, snapshot)
        order = result.order
        fulfilled = result.newlyFulfilled
      }
    } else if (["rejected", "cancelled"].includes(input.status) && order.status === "pending") {
      order = await payload.update({ collection: "orders", id: order.id, data: { status: "failed" }, req })
    } else if (["refunded", "charged_back"].includes(input.status) && order.status === "paid") {
      order = await payload.update({ collection: "orders", id: order.id, data: { status: "refunded" }, req })
      await payload.update({
        collection: "enrollments",
        where: { and: [{ order: { equals: order.id } }, { status: { equals: "active" } }] },
        data: { status: "revoked", revokeReason: `Pago ${input.status}` },
        req,
      })
    }
    if (shouldCommit) await commitTransaction(req)
  } catch (error) {
    await killTransaction(req)
    throw error
  }

  // Fuera de la transacción: un email nunca debe hacer fallar (ni repetir) el cumplimiento.
  if (order.status === "paid" && !order.accessEmailSentAt) {
    order = await deliverAccessEmail(order).catch((error) => {
      payload.logger.error({ err: error, msg: `No se pudo enviar el email de acceso de la orden ${order.id}` })
      return order
    })
  }
  return { order, fulfilled }
}

async function upsertPayment(req: PayloadRequest, input: ProviderPayment) {
  const { payload } = req
  const data = {
    order: input.orderId,
    provider: input.provider,
    providerPaymentId: input.providerPaymentId,
    status: input.status,
    statusDetail: input.statusDetail,
    amountCents: input.amountCents,
    currency: input.currency,
    method: input.method,
    payerEmail: input.payerEmail,
    approvedAt: input.approvedAt,
    raw: input.raw,
  }
  const existing = await payload.find({
    collection: "payments",
    where: { and: [{ provider: { equals: input.provider } }, { providerPaymentId: { equals: input.providerPaymentId } }] },
    limit: 1,
    depth: 0,
    req,
  })
  if (existing.docs[0]) return payload.update({ collection: "payments", id: existing.docs[0].id, data, req })
  return payload.create({ collection: "payments", data, req })
}

async function fulfillOrder(req: PayloadRequest, order: Order, snapshot: OrderSnapshot) {
  const { payload } = req
  const now = new Date().toISOString()
  if (order.status === "paid" && order.fulfilledAt) return { order, newlyFulfilled: false }

  // 1. Alumno: el que ya estaba logueado al comprar, o el dueño del email, o uno nuevo.
  let studentId = relId(order.student)
  if (!studentId) {
    const byEmail = await payload.find({ collection: "students", where: { email: { equals: order.email } }, limit: 1, depth: 0, req })
    studentId =
      byEmail.docs[0]?.id ??
      (
        await payload.create({
          collection: "students",
          data: { email: order.email, name: order.buyerName, password: randomBytes(32).toString("base64url") },
          req,
        })
      ).id
  }

  // 2. Inscripciones: crea las que faltan y reactiva las revocadas.
  for (const courseId of snapshot.courseIds) {
    const existing = await payload.find({
      collection: "enrollments",
      where: { and: [{ student: { equals: studentId } }, { course: { equals: courseId } }] },
      limit: 1,
      depth: 0,
      req,
    })
    const enrollment = existing.docs[0]
    if (!enrollment) {
      await payload.create({
        collection: "enrollments",
        data: { student: studentId, course: courseId, status: "active", source: "purchase", order: order.id, grantedAt: now },
        req,
      })
    } else if (enrollment.status !== "active") {
      await payload.update({
        collection: "enrollments",
        id: enrollment.id,
        data: { status: "active", source: "purchase", order: order.id, revokedAt: null, revokeReason: null, grantedAt: now },
        req,
      })
    }
  }

  // 3. Orden pagada y cumplida.
  const updated = await payload.update({
    collection: "orders",
    id: order.id,
    data: { status: "paid", student: studentId, paidAt: order.paidAt ?? now, fulfilledAt: now },
    req,
  })
  return { order: updated, newlyFulfilled: true }
}

/** Email de acceso. Si la cuenta nunca se activó, incluye el link para crear la contraseña. */
export async function deliverAccessEmail(order: Order): Promise<Order> {
  const payload = await getPayloadClient()
  const studentId = relId(order.student)
  if (!studentId) return order
  const student = await payload.findByID({ collection: "students", id: studentId, depth: 0 })
  const activationToken = student.activatedAt
    ? null
    : await payload.forgotPassword({ collection: "students", data: { email: student.email }, disableEmail: true })
  await sendAccessEmail({
    to: student.email,
    name: student.name || order.buyerName,
    productTitle: (order.snapshot as OrderSnapshot).productTitle,
    activationToken,
  })
  return payload.update({ collection: "orders", id: order.id, data: { accessEmailSentAt: new Date().toISOString() } })
}

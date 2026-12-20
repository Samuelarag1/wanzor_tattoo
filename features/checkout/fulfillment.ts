import "server-only"
import { randomBytes } from "crypto"
import { sql, type PostgresAdapter } from "@payloadcms/db-postgres"
import { commitTransaction, createLocalReq, initTransaction, killTransaction, type PayloadRequest } from "payload"

import { sendAccessEmail } from "@/features/notifications/emails"
import { getPayloadClient } from "@/lib/payload"
import { relId } from "@/lib/rel-id"
import type { Order, Payment } from "@/payload-types"

import { deriveOrderStatus, isStaleStatus } from "./order-status"
import { getSnapshot } from "./queries"

// ÚNICA puerta de entrada de los pagos. La llama el webhook del proveedor (o
// el simulador en desarrollo) DESPUÉS de verificar el pago contra el proveedor:
// nunca la vuelta del navegador. En una sola transacción:
//   1. toma el lock del comprador  2. registra el pago
//   3. deriva el estado de la orden de TODOS sus pagos (order-status.ts)
//   4. otorga o revoca el acceso según ese estado
// Reintentos, duplicados y notificaciones desordenadas dan el mismo resultado.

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

/** Registra (o actualiza) el pago y aplica su efecto sobre la orden y el acceso. */
export async function processProviderPayment(input: ProviderPayment): Promise<{ order: Order; fulfilled: boolean }> {
  const payload = await getPayloadClient()
  const req = await createLocalReq({}, payload)
  const shouldCommit = await initTransaction(req)
  let fulfilled = false
  let order: Order
  try {
    const { email } = await payload.findByID({ collection: "orders", id: input.orderId, depth: 0, select: { email: true }, req })
    await lockBuyer(req, email)
    // Se lee recién con el lock tomado: otra notificación pudo haberla cambiado.
    order = await payload.findByID({ collection: "orders", id: input.orderId, depth: 0, req })
    if (order.provider !== input.provider) throw new Error(`La orden ${order.id} no es de ${input.provider}`)

    await recordPayment(req, input)
    const payments = await payload.find({ collection: "payments", where: { order: { equals: order.id } }, pagination: false, depth: 0, req })
    const status = deriveOrderStatus(order, payments.docs)

    if (status === "paid" && order.status !== "paid") {
      order = await grantAccess(req, order)
      fulfilled = true
    } else if (status !== order.status) {
      if (order.status === "paid") await revokeAccess(req, order, `Pago ${input.status}`)
      order = await payload.update({ collection: "orders", id: order.id, data: { status }, req })
    }
    if (shouldCommit) await commitTransaction(req)
  } catch (error) {
    await killTransaction(req)
    throw error
  }

  // Fuera de la transacción: un email nunca debe hacer fallar (ni repetir) el cumplimiento.
  if (order.status === "paid" && !order.accessEmailSentAt) await deliverAccessEmail(order)
  return { order, fulfilled }
}

const database = (req: Pick<PayloadRequest, "payload">) => req.payload.db as unknown as PostgresAdapter

/** Serializa los pagos de un mismo comprador hasta el fin de la transacción (incluso entre órdenes distintas). */
async function lockBuyer(req: PayloadRequest, email: string) {
  const transactionID = await req.transactionID
  const session = transactionID ? database(req).sessions[transactionID] : undefined
  if (!session) throw new Error("El cumplimiento necesita una transacción activa")
  await session.db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 0))`)
}

async function recordPayment(req: PayloadRequest, input: ProviderPayment) {
  const { payload } = req
  const { orderId, ...rest } = input
  const data = { ...rest, order: orderId }
  const existing = (
    await payload.find({
      collection: "payments",
      where: { and: [{ provider: { equals: input.provider } }, { providerPaymentId: { equals: input.providerPaymentId } }] },
      limit: 1,
      depth: 0,
      req,
    })
  ).docs[0]

  if (!existing) return void (await payload.create({ collection: "payments", data, req }))
  if (relId(existing.order) !== orderId) throw new Error(`El pago ${input.providerPaymentId} pertenece a otra orden`)
  if (isStaleStatus(existing.status, input.status)) {
    payload.logger.warn(`Pago ${input.providerPaymentId}: se ignora "${input.status}" atrasado (ya está "${existing.status}")`)
    return
  }
  await payload.update({ collection: "payments", id: existing.id, data, req })
}

async function grantAccess(req: PayloadRequest, order: Order) {
  const { payload } = req
  const now = new Date().toISOString()

  // Alumno: el que estaba logueado al comprar, o el dueño del email, o uno nuevo.
  let studentId = relId(order.student)
  if (!studentId) {
    const byEmail = await payload.find({ collection: "students", where: { email: { equals: order.email } }, limit: 1, depth: 0, req })
    const student =
      byEmail.docs[0] ??
      (await payload.create({
        collection: "students",
        data: { email: order.email, name: order.buyerName, password: randomBytes(32).toString("base64url") },
        req,
      }))
    studentId = student.id
  }

  for (const courseId of getSnapshot(order).courseIds) {
    const enrollment = (
      await payload.find({
        collection: "enrollments",
        where: { and: [{ student: { equals: studentId } }, { course: { equals: courseId } }] },
        limit: 1,
        depth: 0,
        req,
      })
    ).docs[0]
    // Ya tiene acceso permanente: no se toca.
    if (enrollment?.status === "active" && !enrollment.expiresAt) continue

    const data = { status: "active", source: "purchase", order: order.id, grantedAt: now, expiresAt: null, revokedAt: null, revokeReason: null } as const
    if (enrollment) await payload.update({ collection: "enrollments", id: enrollment.id, data, req })
    else await payload.create({ collection: "enrollments", data: { ...data, student: studentId, course: courseId }, req })
  }

  return payload.update({
    collection: "orders",
    id: order.id,
    data: { status: "paid", student: studentId, paidAt: order.paidAt ?? now, fulfilledAt: now },
    req,
  })
}

/** Revoca lo que otorgó la orden, salvo los cursos que cubre otra orden pagada del mismo alumno. */
async function revokeAccess(req: PayloadRequest, order: Order, reason: string) {
  const { payload } = req
  const [enrollments, otherPaid] = await Promise.all([
    payload.find({
      collection: "enrollments",
      where: { and: [{ order: { equals: order.id } }, { status: { equals: "active" } }] },
      pagination: false,
      depth: 0,
      req,
    }),
    payload.find({
      collection: "orders",
      where: { and: [{ student: { equals: relId(order.student) } }, { status: { equals: "paid" } }, { id: { not_equals: order.id } }] },
      pagination: false,
      depth: 0,
      req,
    }),
  ])
  for (const enrollment of enrollments.docs) {
    const courseId = relId(enrollment.course)!
    const cover = otherPaid.docs.find((other) => getSnapshot(other).courseIds.includes(courseId))
    await payload.update({
      collection: "enrollments",
      id: enrollment.id,
      data: cover ? { order: cover.id } : { status: "revoked", revokeReason: reason },
      req,
    })
  }
}

/** Email de acceso, una sola vez por orden. Si la cuenta nunca se activó, incluye el link para crear la contraseña. */
async function deliverAccessEmail(order: Order) {
  const payload = await getPayloadClient()
  // Reserva atómica: de dos notificaciones simultáneas, solo una envía.
  const claim = await database({ payload }).drizzle.execute(
    sql`UPDATE orders SET access_email_sent_at = now() WHERE id = ${order.id} AND access_email_sent_at IS NULL RETURNING id`,
  )
  if (claim.rows.length === 0) return
  try {
    const student = await payload.findByID({ collection: "students", id: relId(order.student)!, depth: 0 })
    const activationToken = student.activatedAt
      ? null
      : await payload.forgotPassword({ collection: "students", data: { email: student.email }, disableEmail: true })
    await sendAccessEmail({
      to: student.email,
      name: student.name || order.buyerName,
      productTitle: getSnapshot(order).productTitle,
      activationToken,
    })
  } catch (error) {
    payload.logger.error({ err: error, msg: `No se pudo enviar el email de acceso de la orden ${order.id}` })
    // Queda sin enviar: lo reintenta la próxima notificación del proveedor.
    await payload.update({ collection: "orders", id: order.id, data: { accessEmailSentAt: null } })
  }
}

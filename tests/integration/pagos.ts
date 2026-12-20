/**
 * Pruebas del flujo de transacciones (features/checkout/fulfillment.ts) contra
 * una base real: aprobaciones, duplicados, reembolsos y notificaciones fuera de orden.
 *
 *   npm run test:pagos     # base con seed; crea sus propios alumnos y órdenes
 */
import { randomUUID } from "crypto"
import { getPayload } from "payload"

import { processProviderPayment, type ProviderPayment } from "@/features/checkout/fulfillment"
import { getActiveCourseIds } from "@/features/enrollment/access"
import config from "@/payload.config"

if (process.env.NODE_ENV === "production" || process.env.RESEND_API_KEY) {
  throw new Error("Estas pruebas crean órdenes y emails: solo en desarrollo y sin RESEND_API_KEY.")
}

const payload = await getPayload({ config })
let failures = 0
const check = (name: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failures++
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  → ${JSON.stringify(detail)}`}`)
}

const newEmail = () => `pago.${randomUUID().slice(0, 8)}@example.com`

async function createOrder(slug: string, email: string) {
  const product = (await payload.find({ collection: "products", where: { slug: { equals: slug } }, depth: 0 })).docs[0]
  const courseIds = product.courses as string[]
  const priceCents = product.priceCents!
  const order = await payload.create({
    collection: "orders",
    data: {
      email,
      buyerName: "Prueba Pagos",
      product: product.id,
      snapshot: { productTitle: product.title, productSlug: slug, courseIds, priceCents, currency: product.currency },
      amountCents: priceCents,
      currency: product.currency,
      status: "pending",
      provider: "dev",
    },
  })
  return { ...order, courseIds }
}
type TestOrder = Awaited<ReturnType<typeof createOrder>>

const pay = (order: TestOrder, id: string, status: ProviderPayment["status"], extra: Partial<ProviderPayment> = {}) =>
  processProviderPayment({
    provider: "dev",
    providerPaymentId: id,
    orderId: order.id,
    status,
    amountCents: order.amountCents,
    currency: order.currency,
    ...extra,
  })
const statusOf = async (order: TestOrder) => (await payload.findByID({ collection: "orders", id: order.id, depth: 0 })).status
const studentOf = async (email: string) => (await payload.find({ collection: "students", where: { email: { equals: email } }, depth: 0 })).docs[0]
const coursesOf = async (email: string) => {
  const student = await studentOf(email)
  return student ? getActiveCourseIds(student.id) : new Set<string>()
}
const newId = () => `test_${randomUUID()}`

{
  const order = await createOrder("principiante", newEmail())
  const id = newId()
  await pay(order, id, "approved")
  check("pago aprobado → orden pagada y acceso", (await statusOf(order)) === "paid" && (await coursesOf(order.email)).size === 1)
  const again = await pay(order, id, "approved")
  const payments = await payload.count({ collection: "payments", where: { order: { equals: order.id } } })
  check("notificación duplicada → no repite nada", !again.fulfilled && payments.totalDocs === 1)

  await pay(order, id, "refunded")
  check("reembolso → orden reembolsada y acceso revocado", (await statusOf(order)) === "refunded" && (await coursesOf(order.email)).size === 0)
  await pay(order, id, "approved")
  check("'approved' atrasado después del reembolso → NO devuelve el acceso", (await coursesOf(order.email)).size === 0, await statusOf(order))
}
{
  const order = await createOrder("principiante", newEmail())
  const [first, second] = [newId(), newId()]
  await pay(order, first, "approved")
  await pay(order, second, "approved")
  await pay(order, second, "refunded")
  check("pago doble y se devuelve uno → conserva el acceso", (await statusOf(order)) === "paid" && (await coursesOf(order.email)).size === 1, await statusOf(order))
  await pay(order, first, "refunded")
  check("se devuelve también el otro → pierde el acceso", (await coursesOf(order.email)).size === 0)
}
{
  const order = await createOrder("principiante", newEmail())
  const good = newId()
  await pay(order, good, "approved")
  await pay(order, newId(), "approved", { amountCents: 1 })
  check("pago extra con otro monto → la orden sigue pagada", (await statusOf(order)) === "paid", await statusOf(order))
  await pay(order, good, "refunded")
  check("se reembolsa el pago válido → pierde el acceso", (await coursesOf(order.email)).size === 0, await statusOf(order))
}
{
  const email = newEmail()
  const single = await createOrder("principiante", email)
  const bundle = await createOrder("completa", email)
  const [singleId, bundleId] = [newId(), newId()]
  await pay(single, singleId, "approved")
  await pay(bundle, bundleId, "approved")
  await pay(single, singleId, "refunded")
  check("reembolso del nivel suelto → la Academia Completa conserva los 3", (await coursesOf(email)).size === 3, (await coursesOf(email)).size)
  await pay(bundle, bundleId, "refunded")
  check("reembolso de la Academia Completa → sin cursos", (await coursesOf(email)).size === 0, (await coursesOf(email)).size)
}
{
  const email = newEmail()
  const student = await payload.create({ collection: "students", data: { email, name: "Vencida", password: randomUUID() } })
  const order = await createOrder("principiante", email)
  await payload.create({
    collection: "enrollments",
    data: { student: student.id, course: order.courseIds[0], status: "active", source: "admin_grant", expiresAt: "2020-01-01T00:00:00.000Z" },
  })
  await pay(order, newId(), "approved")
  check("compra con una inscripción vencida → recupera el acceso", (await coursesOf(email)).size === 1)
}
{
  const order = await createOrder("principiante", newEmail())
  await pay(order, newId(), "approved", { amountCents: 1 })
  check("monto que no coincide → a revisión y sin acceso", (await statusOf(order)) === "needs_review" && !(await studentOf(order.email)))
}
{
  const order = await createOrder("principiante", newEmail())
  await pay(order, newId(), "rejected")
  check("pago rechazado → orden rechazada", (await statusOf(order)) === "failed")
  await pay(order, newId(), "pending")
  check("nuevo intento en efectivo → vuelve a pendiente", (await statusOf(order)) === "pending", await statusOf(order))
  await pay(order, newId(), "approved")
  check("nuevo intento aprobado → pagada", (await statusOf(order)) === "paid")
}
{
  const email = newEmail()
  const [a, b] = [await createOrder("principiante", email), await createOrder("intermedio", email)]
  const id = newId()
  await pay(a, id, "approved")
  const error = await pay(b, id, "approved").then(() => null, (e: Error) => e)
  check("el pago de una orden no sirve para otra", Boolean(error) && (await statusOf(b)) === "pending")
}
{
  const order = await createOrder("principiante", newEmail())
  const id = newId()
  const results = await Promise.allSettled([1, 2, 3].map(() => pay(order, id, "approved")))
  const fulfilled = results.filter((r) => r.status === "fulfilled" && r.value.fulfilled).length
  check("3 notificaciones simultáneas → un solo cumplimiento y ningún error", fulfilled === 1 && results.every((r) => r.status === "fulfilled"), results.map((r) => r.status))
}

console.log(failures ? `\n${failures} fallas` : "\nTodo OK")
process.exit(failures ? 1 : 0)

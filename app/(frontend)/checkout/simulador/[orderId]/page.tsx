import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { CheckCircle2, CreditCard, FlaskConical, XCircle } from "lucide-react"

import { formatPrice } from "@/features/catalog/queries"
import { simulatePaymentAction } from "@/features/checkout/actions"
import type { OrderSnapshot } from "@/features/checkout/fulfillment"
import { isDevPayments } from "@/lib/env"
import { getPayloadClient } from "@/lib/payload"

export const metadata: Metadata = {
  title: "Simulador de pago",
  robots: { index: false, follow: false },
}

type Params = Promise<{ orderId: string }>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// SOLO DESARROLLO (PAYMENT_PROVIDER=dev): ocupa el lugar del checkout hosteado
// de Mercado Pago. "Aprobar" ejecuta el MISMO cumplimiento que el webhook real.
export default async function PaymentSimulatorPage({ params }: { params: Params }) {
  if (!isDevPayments()) notFound()
  const { orderId } = await params
  if (!UUID.test(orderId)) notFound()

  const payload = await getPayloadClient()
  const order = await payload.findByID({ collection: "orders", id: orderId, depth: 0 }).catch(() => null)
  if (!order || order.provider !== "dev") notFound()
  const snapshot = order.snapshot as OrderSnapshot
  const finished = order.status !== "pending" && order.status !== "failed"

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0d0f14] px-6 py-16">
      <div className="w-full max-w-md">
        <p className="flex items-center justify-center gap-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-sky-300">
          <FlaskConical className="h-3.5 w-3.5" /> Pasarela simulada · desarrollo
        </p>
        <div className="mt-6 border border-white/10 bg-[#151922] p-8 shadow-2xl shadow-black/60">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-400/15">
              <CreditCard className="h-5 w-5 text-sky-300" />
            </span>
            <div>
              <p className="text-sm font-semibold text-white">Pagar {snapshot.productTitle}</p>
              <p className="text-xs text-white/50">{order.email}</p>
            </div>
          </div>
          <div className="mt-8 flex items-end justify-between border-y border-white/10 py-5">
            <span className="text-xs uppercase tracking-widest text-white/50">Total</span>
            <span className="text-3xl font-semibold text-white">{formatPrice(order.amountCents, order.currency)}</span>
          </div>
          <p className="mt-5 text-xs leading-relaxed text-white/50">
            Reemplaza al checkout de Mercado Pago mientras no haya credenciales. No se cobra nada. La aprobación pasa por el mismo
            servicio de cumplimiento que usará el webhook: crea la cuenta, la inscripción y envía el email de acceso.
          </p>

          {finished ? (
            <p className="mt-8 text-center text-sm text-white/70">Esta orden ya fue procesada ({order.status}).</p>
          ) : (
            <div className="mt-8 grid gap-3">
              <form action={simulatePaymentAction.bind(null, order.id, "approved")}>
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 bg-sky-500 py-4 text-sm font-semibold text-white transition-colors hover:bg-sky-400"
                >
                  <CheckCircle2 className="h-4 w-4" /> Aprobar pago
                </button>
              </form>
              <form action={simulatePaymentAction.bind(null, order.id, "rejected")}>
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 border border-white/15 py-4 text-sm font-semibold text-white/80 transition-colors hover:bg-white/5"
                >
                  <XCircle className="h-4 w-4" /> Rechazar pago
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}

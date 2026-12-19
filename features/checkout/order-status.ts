import type { Order, Payment } from "@/payload-types"

// Reglas puras del flujo de transacciones. El estado de la orden se DERIVA de
// todos sus pagos, no del último evento recibido: el resultado es el mismo si
// las notificaciones llegan repetidas o desordenadas.

const PAYMENT_RANK: Record<Payment["status"], number> = {
  pending: 0,
  in_process: 1,
  rejected: 2,
  cancelled: 2,
  approved: 3,
  refunded: 4,
  charged_back: 4,
}

/** Un pago solo avanza: un "approved" atrasado no puede pisar un reembolso. */
export const isStaleStatus = (current: Payment["status"], incoming: Payment["status"]) =>
  PAYMENT_RANK[incoming] < PAYMENT_RANK[current]

export function deriveOrderStatus(
  order: Pick<Order, "status" | "amountCents" | "currency">,
  payments: Pick<Payment, "status" | "amountCents" | "currency">[],
): Order["status"] {
  const has = (...statuses: Payment["status"][]) => payments.some((payment) => statuses.includes(payment.status))
  const matches = (payment: Pick<Payment, "amountCents" | "currency">) =>
    payment.amountCents === order.amountCents && payment.currency === order.currency

  if (payments.some((payment) => payment.status === "approved" && matches(payment))) return "paid"
  if (has("approved")) return "needs_review" // cobrado, pero por otro monto o moneda
  if (has("refunded", "charged_back")) return "refunded"
  if (has("pending", "in_process")) return "pending"
  if (has("rejected", "cancelled")) return "failed"
  return order.status
}

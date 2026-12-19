import "server-only"
import { z } from "zod"

import { getPayloadClient } from "@/lib/payload"
import type { Order } from "@/payload-types"

/** Detalle congelado al comprar (`orders.snapshot`): lo vendido no cambia si después se edita el producto. */
export type OrderSnapshot = { productTitle: string; productSlug: string; courseIds: string[]; priceCents: number; currency: string }

export const getSnapshot = (order: Pick<Order, "snapshot">) => order.snapshot as OrderSnapshot

/** Orden por id; null si el id no es un UUID o no existe. */
export async function findOrder(id: unknown): Promise<Order | null> {
  const parsed = z.string().uuid().safeParse(id)
  if (!parsed.success) return null
  const payload = await getPayloadClient()
  return payload.findByID({ collection: "orders", id: parsed.data, depth: 0, disableErrors: true })
}

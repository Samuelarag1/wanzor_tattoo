import { z } from "zod"

import { getStudent } from "@/features/auth/session"
import { recordVideoProgress } from "@/features/learning/progress"

export const dynamic = "force-dynamic"

const bodySchema = z.object({
  lessonId: z.string().uuid(),
  position: z.number().finite().min(0).max(60 * 60 * 12),
})

// Beacon de progreso del reproductor (fetch keepalive / sendBeacon). Route
// Handler y no Server Action porque sendBeacon necesita una URL estable.
export async function POST(request: Request) {
  // La cookie es SameSite=Lax (no viaja en POST cross-site); además se exige mismo origen.
  const site = request.headers.get("sec-fetch-site")
  if (site && site !== "same-origin") return new Response(null, { status: 403 })

  const student = await getStudent()
  if (!student) return new Response(null, { status: 401 })

  let body: unknown
  try {
    body = JSON.parse(await request.text())
  } catch {
    return new Response(null, { status: 400 })
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return new Response(null, { status: 400 })

  const result = await recordVideoProgress(student.id, parsed.data.lessonId, parsed.data.position)
  if (!result.ok) return new Response(null, { status: 404 })
  return Response.json({ completed: result.completed })
}

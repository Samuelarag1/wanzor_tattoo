import "server-only"
import type { Where } from "payload"

import { getPayloadClient } from "@/lib/payload"

// ÚNICA regla de acceso al contenido: inscripción activa y no vencida.
// Todas las páginas del aula, el beacon de progreso, el visor de PDF y la
// firma de tokens de video pasan por acá.

const activeWhere = (studentId: string, extra: Where[] = []): Where => ({
  and: [
    { student: { equals: studentId } },
    { status: { equals: "active" } },
    { or: [{ expiresAt: { exists: false } }, { expiresAt: { greater_than: new Date().toISOString() } }] },
    ...extra,
  ],
})

export async function getActiveCourseIds(studentId: string): Promise<Set<string>> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: "enrollments",
    where: activeWhere(studentId),
    depth: 0,
    limit: 0,
    pagination: false,
    select: { course: true },
  })
  return new Set(docs.map((doc) => (typeof doc.course === "string" ? doc.course : doc.course.id)))
}

export async function canAccessCourse(studentId: string, courseId: string): Promise<boolean> {
  const payload = await getPayloadClient()
  const { totalDocs } = await payload.count({
    collection: "enrollments",
    where: activeWhere(studentId, [{ course: { equals: courseId } }]),
  })
  return totalDocs > 0
}

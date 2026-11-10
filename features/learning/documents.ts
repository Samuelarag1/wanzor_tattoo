import "server-only"
import { readFile } from "fs/promises"
import path from "path"

import { canAccessCourse } from "@/features/enrollment/access"
import { getPayloadClient } from "@/lib/payload"
import type { LessonResource } from "@/payload-types"

const relId = (value: unknown) =>
  value && typeof value === "object" && "id" in value ? (value as { id: string }).id : (value as string | null | undefined) ?? null

/**
 * Devuelve el PDF de una lección SOLO si el alumno puede verla y el PDF
 * pertenece a esa lección (no alcanza con conocer el id del archivo).
 */
export async function getAccessibleDocument(studentId: string, lessonId: string, documentId: string) {
  const payload = await getPayloadClient()
  const lesson = await payload.findByID({ collection: "lessons", id: lessonId, depth: 0 }).catch(() => null)
  if (!lesson || lesson._status !== "published" || lesson.archivedAt) return null
  const documentIds = (lesson.documents ?? []).map(relId)
  if (!documentIds.includes(documentId)) return null
  const courseId = relId(lesson.course)
  if (!courseId || !(await canAccessCourse(studentId, courseId))) return null
  return payload.findByID({ collection: "lesson-resources", id: documentId, depth: 0 }).catch(() => null)
}

// Cache chico en memoria de los bytes (no de las imágenes: cada alumno lleva su marca de agua).
const cache = new Map<string, Uint8Array>()
const MAX_CACHED = 12

/** Lee el archivo del almacenamiento privado. Hoy disco local; con R2 se reemplaza por un GetObject. */
export async function readDocumentBytes(doc: LessonResource): Promise<Uint8Array> {
  const key = `${doc.id}:${doc.updatedAt}`
  const hit = cache.get(key)
  if (hit) return hit
  if (!doc.filename) throw new Error("PDF sin archivo")
  const payload = await getPayloadClient()
  const uploadConfig = payload.collections["lesson-resources"].config.upload
  const staticDir = typeof uploadConfig === "object" && uploadConfig.staticDir ? uploadConfig.staticDir : ".uploads/lesson-resources"
  const bytes = new Uint8Array(await readFile(path.join(path.resolve(staticDir), path.basename(doc.filename))))
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!)
  cache.set(key, bytes)
  return bytes
}

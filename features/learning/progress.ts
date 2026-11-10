import "server-only"

import { canAccessCourse } from "@/features/enrollment/access"
import { getPayloadClient } from "@/lib/payload"

import { AUTO_COMPLETE_RATIO } from "./outline"

const relId = (value: string | { id: string } | null | undefined) => (value && typeof value === "object" ? value.id : value) ?? null

async function loadAccessibleLesson(studentId: string, lessonId: string) {
  const payload = await getPayloadClient()
  const lesson = await payload.findByID({ collection: "lessons", id: lessonId, depth: 0 }).catch(() => null)
  if (!lesson || lesson._status !== "published" || lesson.archivedAt) return null
  const courseId = relId(lesson.course)
  if (!courseId || !(await canAccessCourse(studentId, courseId))) return null
  return { lesson, courseId }
}

/**
 * Guarda la posición de un video (beacon cada ~15 s). Una sola fila por
 * (alumno, lección). Se completa sola al llegar al 90 % y nunca "se descompleta".
 */
export async function recordVideoProgress(studentId: string, lessonId: string, positionSeconds: number) {
  const found = await loadAccessibleLesson(studentId, lessonId)
  if (!found) return { ok: false as const }
  const { lesson, courseId } = found
  const payload = await getPayloadClient()

  const duration = lesson.durationSeconds ?? null
  const position = Math.max(0, Math.round(duration ? Math.min(positionSeconds, duration) : positionSeconds))

  const existing = (
    await payload.find({
      collection: "lesson-progress",
      where: { and: [{ student: { equals: studentId } }, { lesson: { equals: lessonId } }] },
      limit: 1,
      depth: 0,
    })
  ).docs[0]

  const maxPosition = Math.max(existing?.maxPositionSeconds ?? 0, position)
  const reachedEnd = duration ? maxPosition >= duration * AUTO_COMPLETE_RATIO : false
  const alreadyCompleted = existing?.status === "completed"
  const completesNow = !alreadyCompleted && reachedEnd

  const data = {
    lastPositionSeconds: position,
    maxPositionSeconds: maxPosition,
    ...(completesNow ? { status: "completed" as const, completedAt: new Date().toISOString(), completionSource: "auto" as const } : {}),
  }

  try {
    if (existing) {
      await payload.update({ collection: "lesson-progress", id: existing.id, data })
    } else {
      await payload.create({
        collection: "lesson-progress",
        data: { student: studentId, lesson: lessonId, course: courseId, status: "in_progress", ...data },
      })
    }
  } catch {
    // Dos beacons simultáneos chocan con el único (alumno, lección): el siguiente beacon lo corrige.
    return { ok: true as const, completed: alreadyCompleted }
  }
  if (completesNow) await markCourseCompletionIfDone(studentId, courseId)
  return { ok: true as const, completed: alreadyCompleted || completesNow }
}

/** Marcar / desmarcar como completada (textos, PDFs, o un video que el alumno ya conoce). */
export async function setLessonCompleted(studentId: string, lessonId: string, completed: boolean) {
  const found = await loadAccessibleLesson(studentId, lessonId)
  if (!found) return { ok: false as const }
  const { courseId } = found
  const payload = await getPayloadClient()
  const existing = (
    await payload.find({
      collection: "lesson-progress",
      where: { and: [{ student: { equals: studentId } }, { lesson: { equals: lessonId } }] },
      limit: 1,
      depth: 0,
    })
  ).docs[0]

  const data: { status: "completed" | "in_progress"; completedAt: string | null; completionSource: "manual" | null } = completed
    ? { status: "completed", completedAt: new Date().toISOString(), completionSource: "manual" }
    : { status: "in_progress", completedAt: null, completionSource: null }

  if (existing) await payload.update({ collection: "lesson-progress", id: existing.id, data })
  else await payload.create({ collection: "lesson-progress", data: { student: studentId, lesson: lessonId, course: courseId, lastPositionSeconds: 0, maxPositionSeconds: 0, ...data } })

  if (completed) await markCourseCompletionIfDone(studentId, courseId)
  return { ok: true as const, completed }
}

async function markCourseCompletionIfDone(studentId: string, courseId: string) {
  const payload = await getPayloadClient()
  const [total, done] = await Promise.all([
    payload.count({
      collection: "lessons",
      where: { and: [{ course: { equals: courseId } }, { _status: { equals: "published" } }, { archivedAt: { exists: false } }] },
    }),
    payload.count({
      collection: "lesson-progress",
      where: { and: [{ student: { equals: studentId } }, { course: { equals: courseId } }, { status: { equals: "completed" } }] },
    }),
  ])
  if (total.totalDocs === 0 || done.totalDocs < total.totalDocs) return
  await payload.update({
    collection: "enrollments",
    where: { and: [{ student: { equals: studentId } }, { course: { equals: courseId } }, { completedAt: { exists: false } }] },
    data: { completedAt: new Date().toISOString() },
  })
}

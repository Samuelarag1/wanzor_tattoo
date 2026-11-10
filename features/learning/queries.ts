import "server-only"

import { courseImage } from "@/features/catalog/queries"
import { getActiveCourseIds } from "@/features/enrollment/access"
import { getPayloadClient } from "@/lib/payload"
import type { Course, Lesson, LessonResource } from "@/payload-types"

import { courseProgress, courseStats, type CourseIcon, type CourseProgress, type CourseStats, type OutlineModule } from "./outline"

// Consultas del aula. Reciben el id del alumno (no leen cookies) y aplican
// la regla de acceso de features/enrollment antes de devolver contenido.
// Devuelven DTOs mínimos: lo que se pasa a un Client Component termina en el HTML.

export type StudentCourseDTO = {
  id: string
  slug: string
  title: string
  tagline: string | null
  order: number
  icon: CourseIcon
  image: { src: string; position: string } | null
  enrolled: boolean
  modules: OutlineModule[]
  stats: CourseStats
  progress: CourseProgress
}

const id = (value: string | { id: string } | null | undefined) => (value && typeof value === "object" ? value.id : value) ?? null

async function loadOutlines(courseIds: string[], studentId: string) {
  const payload = await getPayloadClient()
  if (courseIds.length === 0) return new Map<string, OutlineModule[]>()

  const [modules, lessons, progress] = await Promise.all([
    payload.find({
      collection: "modules",
      where: { course: { in: courseIds } },
      sort: "sortOrder",
      pagination: false,
      depth: 0,
      select: { title: true, course: true, sortOrder: true },
    }),
    payload.find({
      collection: "lessons",
      where: { and: [{ course: { in: courseIds } }, { _status: { equals: "published" } }, { archivedAt: { exists: false } }] },
      sort: "sortOrder",
      pagination: false,
      depth: 0,
      select: { title: true, slug: true, kind: true, module: true, durationSeconds: true, sortOrder: true },
    }),
    payload.find({
      collection: "lesson-progress",
      where: { and: [{ student: { equals: studentId } }, { course: { in: courseIds } }, { status: { equals: "completed" } }] },
      pagination: false,
      depth: 0,
      select: { lesson: true },
    }),
  ])

  const completed = new Set(progress.docs.map((doc) => id(doc.lesson)))
  const lessonsByModule = new Map<string, OutlineModule["lessons"]>()
  for (const lesson of lessons.docs) {
    const moduleId = id(lesson.module)!
    const list = lessonsByModule.get(moduleId) ?? []
    list.push({
      id: lesson.id,
      slug: lesson.slug,
      title: lesson.title,
      kind: lesson.kind,
      durationSeconds: lesson.durationSeconds ?? null,
      completed: completed.has(lesson.id),
    })
    lessonsByModule.set(moduleId, list)
  }

  const outlines = new Map<string, OutlineModule[]>()
  for (const courseModule of modules.docs) {
    const lessonsOfModule = lessonsByModule.get(courseModule.id) ?? []
    if (lessonsOfModule.length === 0) continue
    const courseId = id(courseModule.course)!
    const list = outlines.get(courseId) ?? []
    list.push({ id: courseModule.id, title: courseModule.title, lessons: lessonsOfModule })
    outlines.set(courseId, list)
  }
  return outlines
}

function toCourseDTO(course: Course, modules: OutlineModule[], enrolled: boolean): StudentCourseDTO {
  return {
    id: course.id,
    slug: course.slug,
    title: course.title,
    tagline: course.tagline ?? null,
    order: course.sortOrder,
    icon: (course.icon ?? "sparkles") as CourseIcon,
    image: courseImage(course),
    enrolled,
    modules,
    stats: courseStats(modules),
    progress: courseProgress(modules),
  }
}

/** Panel del alumno: todos los cursos publicados, marcando cuáles tiene activos y su progreso. */
export async function getStudentDashboard(studentId: string): Promise<StudentCourseDTO[]> {
  const payload = await getPayloadClient()
  const [courses, activeIds] = await Promise.all([
    payload.find({
      collection: "courses",
      where: { and: [{ _status: { equals: "published" } }] },
      sort: "sortOrder",
      pagination: false,
      depth: 1,
    }),
    getActiveCourseIds(studentId),
  ])
  // Un curso archivado sigue visible solo para quien lo tiene.
  const visible = courses.docs.filter((course) => !course.archivedAt || activeIds.has(course.id))
  const outlines = await loadOutlines(
    visible.map((course) => course.id),
    studentId,
  )
  return visible.map((course) => toCourseDTO(course, outlines.get(course.id) ?? [], activeIds.has(course.id)))
}

export async function getStudentCourse(studentId: string, courseSlug: string): Promise<StudentCourseDTO | null> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: "courses",
    where: { and: [{ slug: { equals: courseSlug } }, { _status: { equals: "published" } }] },
    limit: 1,
    depth: 1,
  })
  const course = docs[0]
  if (!course) return null
  const activeIds = await getActiveCourseIds(studentId)
  const enrolled = activeIds.has(course.id)
  if (course.archivedAt && !enrolled) return null
  const outlines = await loadOutlines([course.id], studentId)
  return toCourseDTO(course, outlines.get(course.id) ?? [], enrolled)
}

export type LessonDocumentDTO = { id: string; title: string; pageCount: number }

export type LessonForStudentDTO = {
  course: StudentCourseDTO
  lesson: {
    id: string
    slug: string
    title: string
    kind: Lesson["kind"]
    summary: string | null
    durationSeconds: number | null
    completed: boolean
    lastPositionSeconds: number
    videoAssetId: string | null
    documents: LessonDocumentDTO[]
  }
  moduleIndex: number
  lessonIndex: number
  module: OutlineModule
  previous: { slug: string; title: string } | null
  next: { slug: string; title: string } | null
}

/**
 * Lección completa para el reproductor. Devuelve null si no existe o si el
 * alumno no tiene acceso al curso: la página decide a dónde redirigir.
 */
export async function getLessonForStudent(
  studentId: string,
  courseSlug: string,
  lessonSlug: string,
): Promise<{ status: "ok"; data: LessonForStudentDTO } | { status: "not_found" | "locked" }> {
  const course = await getStudentCourse(studentId, courseSlug)
  if (!course) return { status: "not_found" }

  const ordered = course.modules.flatMap((courseModule, moduleIndex) =>
    courseModule.lessons.map((lesson, lessonIndex) => ({ lesson, courseModule, moduleIndex, lessonIndex })),
  )
  const index = ordered.findIndex((item) => item.lesson.slug === lessonSlug)
  if (index === -1) return { status: "not_found" }
  if (!course.enrolled) return { status: "locked" }

  const payload = await getPayloadClient()
  const current = ordered[index]
  const [lesson, progress] = await Promise.all([
    payload.findByID({ collection: "lessons", id: current.lesson.id, depth: 1 }),
    payload.find({
      collection: "lesson-progress",
      where: { and: [{ student: { equals: studentId } }, { lesson: { equals: current.lesson.id } }] },
      limit: 1,
      depth: 0,
    }),
  ])

  const documents = (lesson.documents ?? [])
    .filter((doc): doc is LessonResource => typeof doc === "object" && doc !== null)
    .map((doc) => ({ id: doc.id, title: doc.title, pageCount: doc.pageCount ?? 0 }))

  return {
    status: "ok",
    data: {
      course,
      lesson: {
        id: lesson.id,
        slug: lesson.slug,
        title: lesson.title,
        kind: lesson.kind,
        summary: lesson.summary ?? null,
        durationSeconds: lesson.durationSeconds ?? null,
        completed: current.lesson.completed,
        lastPositionSeconds: progress.docs[0]?.lastPositionSeconds ?? 0,
        videoAssetId: id(lesson.video as string | { id: string } | null | undefined),
        documents,
      },
      moduleIndex: current.moduleIndex,
      lessonIndex: current.lessonIndex,
      module: current.courseModule,
      previous: ordered[index - 1] ? { slug: ordered[index - 1].lesson.slug, title: ordered[index - 1].lesson.title } : null,
      next: ordered[index + 1] ? { slug: ordered[index + 1].lesson.slug, title: ordered[index + 1].lesson.title } : null,
    },
  }
}

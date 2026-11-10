// Tipos y cálculos PUROS del aula (sin servidor): los usan tanto las
// consultas como los componentes visuales.

export type LessonKind = "video" | "text" | "pdf"
export type CourseIcon = "sparkles" | "flame" | "crown"

export type OutlineLesson = {
  id: string
  slug: string
  title: string
  kind: LessonKind
  durationSeconds: number | null
  completed: boolean
}

export type OutlineModule = { id: string; title: string; lessons: OutlineLesson[] }

export type CourseProgress = {
  completed: number
  total: number
  percent: number
  next: { lesson: OutlineLesson; module: OutlineModule; moduleIndex: number } | null
}

export type CourseStats = { modules: number; lessons: number; minutes: number; pdfs: number }

export function courseStats(modules: OutlineModule[]): CourseStats {
  const lessons = modules.flatMap((courseModule) => courseModule.lessons)
  return {
    modules: modules.length,
    lessons: lessons.length,
    minutes: Math.round(lessons.reduce((total, lesson) => total + (lesson.durationSeconds ?? 0), 0) / 60),
    pdfs: lessons.filter((lesson) => lesson.kind === "pdf").length,
  }
}

export function courseProgress(modules: OutlineModule[]): CourseProgress {
  const ordered = modules.flatMap((courseModule, moduleIndex) =>
    courseModule.lessons.map((lesson) => ({ lesson, module: courseModule, moduleIndex })),
  )
  const completed = ordered.filter(({ lesson }) => lesson.completed).length
  return {
    completed,
    total: ordered.length,
    percent: ordered.length ? Math.round((completed / ordered.length) * 100) : 0,
    next: ordered.find(({ lesson }) => !lesson.completed) ?? null,
  }
}

export function formatDuration(seconds: number | null | undefined) {
  if (!seconds) return null
  const minutes = Math.max(1, Math.round(seconds / 60))
  return `${minutes} min`
}

export const pad = (value: number) => String(value).padStart(2, "0")

/** Regla de completitud automática de un video: 90 % visto (docs/funcionamiento-esperado.md). */
export const AUTO_COMPLETE_RATIO = 0.9

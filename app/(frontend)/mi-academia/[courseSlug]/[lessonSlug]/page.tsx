import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ArrowLeft, ArrowRight, ChevronRight, Clock } from "lucide-react"

import { CourseOutline } from "@/components/academia/course-outline"
import { StudentHeader } from "@/components/academia/student-header"
import { requireStudent } from "@/features/auth/session"
import { CompleteLessonButton } from "@/features/learning/components/complete-lesson-button"
import { LessonPlayer } from "@/features/learning/components/lesson-player"
import { PdfViewer } from "@/features/learning/components/pdf-viewer"
import { formatDuration, pad } from "@/features/learning/outline"
import { getPlayback } from "@/features/learning/playback"
import { getLessonForStudent } from "@/features/learning/queries"

type Params = Promise<{ courseSlug: string; lessonSlug: string }>

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

const kindLabel = { video: "Video", pdf: "Guía PDF", text: "Lectura" } as const

// Lección. Orden de los controles: sesión → inscripción → recién ahí se
// firma el token del video o se habilita el visor del PDF.
export default async function LessonPage({ params }: { params: Params }) {
  const { courseSlug, lessonSlug } = await params
  const student = await requireStudent(`/mi-academia/${courseSlug}/${lessonSlug}`)
  const result = await getLessonForStudent(student.id, courseSlug, lessonSlug)
  if (result.status !== "ok") {
    if (result.status === "locked") redirect(`/mi-academia/${courseSlug}`)
    notFound()
  }

  const { course, lesson, module: courseModule, moduleIndex, lessonIndex, previous, next } = result.data
  const label = `Lección ${moduleIndex + 1}.${lessonIndex + 1}`
  const [mainDocument, ...extraDocuments] = lesson.documents
  const resources = lesson.kind === "pdf" ? extraDocuments : lesson.documents
  const playback = lesson.kind === "video" ? await getPlayback(lesson.videoAssetId, lesson.durationSeconds) : null

  return (
    <div className="min-h-screen">
      <StudentHeader student={student} active="cursos" />

      <div className="mx-auto grid max-w-[1600px] lg:grid-cols-[1fr_400px]">
        <main className="min-w-0 px-6 py-8 lg:px-10">
          <nav className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
            <Link href="/mi-academia" className="hover:text-foreground">
              Mis cursos
            </Link>
            <ChevronRight className="h-3 w-3" />
            <Link href={`/mi-academia/${course.slug}`} className="hover:text-foreground">
              {course.title}
            </Link>
            <ChevronRight className="h-3 w-3" />
            <span className="text-foreground">Módulo {pad(moduleIndex + 1)}</span>
          </nav>

          <div className="mt-6">
            {lesson.kind === "video" && playback && (
              <LessonPlayer
                key={lesson.id}
                lessonId={lesson.id}
                playback={playback}
                startAt={lesson.completed ? 0 : lesson.lastPositionSeconds}
                completed={lesson.completed}
                poster={course.image?.src ?? null}
                posterPosition={course.image?.position ?? "50% 50%"}
                label={label}
              />
            )}
            {lesson.kind === "pdf" &&
              (mainDocument ? (
                <PdfViewer lessonId={lesson.id} documentId={mainDocument.id} title={mainDocument.title} pageCount={mainDocument.pageCount} />
              ) : (
                <div className="border border-border bg-card px-8 py-16 text-center text-sm text-muted-foreground">
                  El PDF de esta lección todavía no está disponible.
                </div>
              ))}
          </div>

          <div className="mt-8 flex flex-col gap-6 border-b border-border pb-8 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-accent">
                Módulo {pad(moduleIndex + 1)} · {courseModule.title}
              </p>
              <h1 className="mt-2 font-heading text-3xl font-bold uppercase tracking-tight text-foreground md:text-4xl">{lesson.title}</h1>
              <p className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
                <span>{label}</span>
                {lesson.kind === "video" && lesson.durationSeconds ? (
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" /> {formatDuration(lesson.durationSeconds)}
                  </span>
                ) : null}
                <span className="uppercase tracking-widest">{kindLabel[lesson.kind]}</span>
              </p>
            </div>
            <CompleteLessonButton key={`${lesson.id}-${lesson.completed}`} lessonId={lesson.id} completed={lesson.completed} />
          </div>

          <div className="mt-8 grid gap-10 xl:grid-cols-[1fr_320px]">
            {lesson.summary && (
              <section>
                <h2 className="font-heading text-lg font-bold uppercase tracking-tight text-foreground">Sobre esta lección</h2>
                <p className="mt-3 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{lesson.summary}</p>
              </section>
            )}
            {resources.length > 0 && (
              <section>
                <h2 className="font-heading text-lg font-bold uppercase tracking-tight text-foreground">Material de lectura</h2>
                <div className="mt-3 space-y-6">
                  {resources.map((resource) => (
                    <PdfViewer key={resource.id} lessonId={lesson.id} documentId={resource.id} title={resource.title} pageCount={resource.pageCount} />
                  ))}
                </div>
              </section>
            )}
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2">
            {previous ? (
              <Link href={`/mi-academia/${course.slug}/${previous.slug}`} className="group border border-border p-5 transition-colors hover:border-accent/40">
                <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">
                  <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-1" /> Anterior
                </span>
                <span className="mt-2 block truncate text-sm text-foreground">{previous.title}</span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link
                href={`/mi-academia/${course.slug}/${next.slug}`}
                className="group border border-accent/40 bg-accent/[0.04] p-5 text-right transition-colors hover:bg-accent/[0.08]"
              >
                <span className="flex items-center justify-end gap-2 text-[10px] font-semibold uppercase tracking-[0.25em] text-accent">
                  Siguiente <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </span>
                <span className="mt-2 block truncate text-sm text-foreground">{next.title}</span>
              </Link>
            )}
          </div>
        </main>

        <aside className="border-t border-border bg-card/40 lg:border-l lg:border-t-0">
          <div className="lg:sticky lg:top-[65px] lg:max-h-[calc(100vh-65px)] lg:overflow-y-auto">
            <div className="border-b border-border p-6">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-accent">Nivel {pad(course.order)}</p>
              <p className="mt-1 font-heading text-2xl font-bold uppercase tracking-tight text-foreground">{course.title}</p>
              <div className="mt-4 h-1.5 w-full bg-border">
                <div className="h-full bg-accent transition-[width] duration-700" style={{ width: `${course.progress.percent}%` }} />
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                {course.progress.completed} de {course.progress.total} lecciones · {course.progress.percent}%
              </p>
            </div>
            <div className="p-3">
              <CourseOutline courseSlug={course.slug} modules={course.modules} currentLessonSlug={lesson.slug} variant="compact" />
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

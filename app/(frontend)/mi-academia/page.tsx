import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { AlignLeft, ArrowRight, CheckCircle2, Clock, FileText, GraduationCap, Layers, Lock, Play, PlayCircle, Sparkles, TrendingUp } from "lucide-react"

import { StudentHeader } from "@/components/academia/student-header"
import { requireStudent } from "@/features/auth/session"
import { pad } from "@/features/learning/outline"
import { getStudentDashboard } from "@/features/learning/queries"

export const metadata: Metadata = {
  title: "Mi Academia",
  robots: { index: false, follow: false },
}

type SearchParams = Promise<{ bienvenida?: string }>

// Panel privado del alumno: cursos activos, progreso real y "continuar".
export default async function MiAcademiaPage({ searchParams }: { searchParams: SearchParams }) {
  const student = await requireStudent("/mi-academia")
  const { bienvenida } = await searchParams
  const courses = await getStudentDashboard(student.id)

  const enrolled = courses.filter((course) => course.enrolled)
  const current = enrolled.find((course) => course.progress.next) ?? enrolled[0]
  const next = current?.progress.next ?? null
  const completedLessons = enrolled.reduce((total, course) => total + course.progress.completed, 0)
  const minutesDone = enrolled.reduce(
    (total, course) =>
      total +
      Math.round(
        course.modules
          .flatMap((courseModule) => courseModule.lessons)
          .filter((lesson) => lesson.completed)
          .reduce((sum, lesson) => sum + (lesson.durationSeconds ?? 0), 0) / 60,
      ),
    0,
  )
  const lockedCount = courses.length - enrolled.length
  const firstName = (student.name || student.email.split("@")[0]).split(" ")[0]
  const NextIcon = next?.lesson.kind === "pdf" ? FileText : next?.lesson.kind === "text" ? AlignLeft : Play

  return (
    <div className="min-h-screen">
      <StudentHeader student={student} active="cursos" />

      <main className="mx-auto max-w-7xl px-6 pb-24 pt-12">
        {bienvenida && (
          <div className="mb-10 flex items-center gap-4 border border-accent/40 bg-accent/[0.06] px-6 py-4 text-sm text-foreground">
            <Sparkles className="h-5 w-5 shrink-0 text-accent" />
            Tu cuenta quedó activada. Ya podés ingresar con tu email y contraseña, o con Google.
          </div>
        )}

        <p className="text-xs uppercase tracking-[0.4em] text-accent">Mi Academia</p>
        <h1 className="mt-3 font-heading text-4xl font-bold uppercase tracking-tight text-foreground md:text-5xl">Hola, {firstName}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {enrolled.length > 0
            ? `Tenés ${enrolled.length} de ${courses.length} niveles activos. Seguí donde lo dejaste.`
            : "Todavía no tenés niveles activos. Elegí por dónde empezar."}
        </p>

        {current && next && (
          <Link
            href={`/mi-academia/${current.slug}/${next.lesson.slug}`}
            className="group mt-10 grid overflow-hidden border border-accent/40 bg-card transition-colors hover:border-accent md:grid-cols-[1.1fr_1fr]"
          >
            <div className="relative aspect-video md:aspect-auto md:min-h-[300px]">
              {current.image && (
                <Image
                  src={current.image.src}
                  alt={current.title}
                  fill
                  sizes="(max-width: 768px) 100vw, 55vw"
                  className="object-cover transition-transform duration-700 group-hover:scale-105"
                  style={{ objectPosition: current.image.position }}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-transparent to-card/80" />
              <div className="absolute inset-0 bg-background/30" />
              <span className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-[0_0_60px_rgba(214,176,76,0.35)] transition-transform group-hover:scale-110">
                <NextIcon className={next.lesson.kind === "video" ? "ml-1 h-6 w-6" : "h-6 w-6"} fill={next.lesson.kind === "video" ? "currentColor" : "none"} />
              </span>
            </div>
            <div className="flex flex-col justify-center p-8 md:p-10">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-accent">
                {current.progress.completed > 0 ? "Continuá donde lo dejaste" : "Empezá tu primer nivel"}
              </p>
              <p className="mt-4 text-xs uppercase tracking-widest text-muted-foreground">
                {current.title} · Módulo {pad(next.moduleIndex + 1)} · {next.module.title}
              </p>
              <p className="mt-2 font-heading text-3xl font-bold uppercase leading-tight tracking-tight text-foreground">{next.lesson.title}</p>
              <div className="mt-8">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                  <span>Progreso del nivel</span>
                  <span className="text-foreground">{current.progress.percent}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full bg-border">
                  <div className="h-full bg-accent transition-[width] duration-700" style={{ width: `${current.progress.percent}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {current.progress.completed} de {current.progress.total} lecciones completadas
                </p>
              </div>
              <span className="mt-8 inline-flex items-center gap-3 self-start bg-accent px-6 py-3 text-xs font-bold uppercase tracking-[0.2em] text-accent-foreground">
                {current.progress.completed > 0 ? "Continuar lección" : "Empezar"}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </Link>
        )}

        <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Metric icon={GraduationCap} value={`${enrolled.length}/${courses.length}`} label="Niveles activos" />
          <Metric icon={CheckCircle2} value={pad(completedLessons)} label="Lecciones completadas" />
          <Metric icon={Clock} value={`${minutesDone} min`} label="Contenido visto" />
          <Metric icon={TrendingUp} value={`${current?.progress.percent ?? 0}%`} label="Avance actual" />
        </div>

        <div className="mt-16 flex items-end justify-between">
          <h2 className="font-heading text-2xl font-bold uppercase tracking-tight text-foreground md:text-3xl">Mis niveles</h2>
          <Link href="/academia" className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground hover:text-accent">
            Ver catálogo
          </Link>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-3">
          {courses.map((course) => (
            <div
              key={course.id}
              className={`group flex flex-col overflow-hidden border ${course.enrolled ? "border-accent/50 bg-card" : "border-border bg-card/60"}`}
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden">
                {course.image && (
                  <Image
                    src={course.image.src}
                    alt={course.title}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className={`object-cover transition-transform duration-700 group-hover:scale-105 ${course.enrolled ? "" : "opacity-60 grayscale"}`}
                    style={{ objectPosition: course.image.position }}
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-card via-card/20 to-transparent" />
                <span
                  className={`absolute left-4 top-4 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] ${
                    course.enrolled ? "bg-accent text-accent-foreground" : "border border-white/15 bg-background/70 text-muted-foreground backdrop-blur"
                  }`}
                >
                  {course.enrolled ? (course.progress.percent === 100 ? "Completado" : "Activo") : "Bloqueado"}
                </span>
                {!course.enrolled && (
                  <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-background/70 backdrop-blur">
                    <Lock className="h-5 w-5 text-muted-foreground" />
                  </span>
                )}
              </div>

              <div className="flex flex-1 flex-col p-6">
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-accent">Nivel {pad(course.order)}</p>
                <p className="mt-1 font-heading text-2xl font-bold uppercase tracking-tight text-foreground">{course.title}</p>
                <p className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-accent" />
                    {course.stats.modules} módulos
                  </span>
                  <span className="flex items-center gap-1.5">
                    <PlayCircle className="h-3.5 w-3.5 text-accent" />
                    {course.stats.lessons} lecciones
                  </span>
                </p>

                <div className="mt-auto pt-6">
                  {course.enrolled ? (
                    <>
                      <div className="h-1 w-full bg-border">
                        <div className="h-full bg-accent" style={{ width: `${course.progress.percent}%` }} />
                      </div>
                      <p className="mt-2 text-[11px] text-muted-foreground">{course.progress.percent}% completado</p>
                      <Link
                        href={`/mi-academia/${course.slug}`}
                        className="mt-5 flex items-center justify-center gap-2 whitespace-nowrap bg-accent py-3 text-xs font-bold uppercase tracking-[0.2em] text-accent-foreground transition-opacity hover:opacity-90"
                      >
                        Ir al curso <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </>
                  ) : (
                    <Link
                      href={`/academia/${course.slug}`}
                      className="flex items-center justify-center gap-2 whitespace-nowrap border border-foreground/20 py-3 text-xs font-bold uppercase tracking-[0.2em] text-foreground transition-colors hover:bg-foreground hover:text-background"
                    >
                      <Lock className="h-3.5 w-3.5" /> Desbloquear nivel
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {lockedCount > 0 && (
          <Link
            href="/academia/completa"
            className="group mt-8 flex flex-col items-start justify-between gap-6 border border-accent/40 bg-accent/[0.04] p-8 transition-colors hover:bg-accent/[0.08] md:flex-row md:items-center"
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-accent">Academia Completa</p>
              <p className="mt-2 font-heading text-2xl font-bold uppercase tracking-tight text-foreground">
                Desbloqueá los {courses.length} niveles en un solo acceso
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-3 bg-accent px-6 py-3 text-xs font-bold uppercase tracking-[0.2em] text-accent-foreground">
              Ver oferta <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
        )}
      </main>
    </div>
  )
}

function Metric({ icon: Icon, value, label }: { icon: typeof Clock; value: string; label: string }) {
  return (
    <div className="flex items-center gap-4 border border-border bg-card p-5">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center border border-accent/30 bg-accent/10">
        <Icon className="h-5 w-5 text-accent" strokeWidth={1.75} />
      </span>
      <div>
        <p className="font-heading text-2xl font-bold leading-none text-foreground">{value}</p>
        <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</p>
      </div>
    </div>
  )
}

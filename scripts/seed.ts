/**
 * Carga inicial de DESARROLLO: los cursos, módulos, lecciones y productos de
 * la demo (lib/mock/academia.ts), PDFs de muestra, un admin y un alumno de prueba.
 *
 *   npm run db:seed              # solo si la base está vacía
 *   SEED_RESET=1 npm run db:seed # borra el contenido y lo vuelve a cargar
 *
 * Los precios son PROVISORIOS para poder probar el checkout: se cargan los
 * reales desde /admin cuando el negocio los defina.
 */
import path from "path"
import { fileURLToPath } from "url"
import { getPayload } from "payload"

import config from "../payload.config"
import { mockLevels, mockProducts } from "../lib/mock/academia"
import { buildSamplePdf } from "./sample-pdf"

const dirname = path.dirname(fileURLToPath(import.meta.url))
const publicDir = path.resolve(dirname, "../public")

if (process.env.NODE_ENV === "production") {
  throw new Error("El seed es solo para desarrollo.")
}

// NODE_ENV no alcanza: apuntando DATABASE_URI a producción desde una máquina local,
// SEED_RESET borraría alumnos y órdenes reales y quedaría un admin con clave pública.
const dbHost = new URL(process.env.DATABASE_URI ?? "").hostname
if (!["localhost", "127.0.0.1", "[::1]"].includes(dbHost)) {
  throw new Error(`El seed solo corre contra una base local (DATABASE_URI apunta a ${dbHost}).`)
}

const ADMIN = { email: "admin@wanzor.local", password: "wanzor-admin-dev", name: "Admin Wanzor" }
const DEMO_STUDENT = { email: "lucia@ejemplo.com", password: "demo1234", name: "Lucía Paz" }
// Provisorios (centavos): los define el negocio (docs/recap.md).
const PLACEHOLDER_PRICES: Record<string, number> = {
  principiante: 1_000_00,
  intermedio: 1_500_00,
  profesional: 2_000_00,
  completa: 3_500_00,
}

async function main() {
const payload = await getPayload({ config })
const log = (message: string) => payload.logger.info(`[seed] ${message}`)

const { totalDocs: existingCourses } = await payload.count({ collection: "courses" })
if (existingCourses > 0) {
  if (process.env.SEED_RESET !== "1") {
    log("Ya hay cursos cargados. Para borrar y recargar: SEED_RESET=1 npm run db:seed")
    process.exit(0)
  }
  log("Borrando datos de desarrollo…")
  for (const collection of [
    "lesson-progress",
    "enrollments",
    "payments",
    "orders",
    "products",
    "lessons",
    "modules",
    "courses",
    "video-assets",
    "lesson-resources",
    "media",
    "students",
  ] as const) {
    await payload.delete({ collection, where: { id: { exists: true } } })
  }
}

// --- Staff -------------------------------------------------------------------
const { totalDocs: existingUsers } = await payload.count({ collection: "users" })
if (existingUsers === 0) {
  await payload.create({ collection: "users", data: { ...ADMIN, role: "admin" } })
  log(`Admin creado: ${ADMIN.email} / ${ADMIN.password}`)
}

// --- Imágenes ------------------------------------------------------------------
const mediaByPath = new Map<string, string>()
async function mediaFor(publicPath: string, alt: string) {
  const cached = mediaByPath.get(publicPath)
  if (cached) return cached
  const doc = await payload.create({
    collection: "media",
    data: { alt },
    filePath: path.join(publicDir, publicPath.replace(/^\//, "")),
  })
  mediaByPath.set(publicPath, doc.id)
  return doc.id
}

const minutesToSeconds = (duration?: string) => {
  const match = duration?.match(/(\d+)/)
  return match ? Number(match[1]) * 60 : undefined
}

const asItems = (lines: string[]) => lines.map((text) => ({ text }))

// --- Cursos, módulos y lecciones ---------------------------------------------
const courseIdBySlug = new Map<string, string>()
let demoFirstLessons: { lesson: string; course: string; seconds: number }[] = []

for (const level of mockLevels) {
  const course = await payload.create({
    collection: "courses",
    data: {
      title: level.title,
      slug: level.slug,
      sortOrder: level.order,
      icon: level.icon,
      tagline: level.tagline,
      summary: level.summary,
      coverImage: await mediaFor(level.image, `Nivel ${level.title}`),
      coverPosition: level.imagePosition,
      outcomes: asItems(level.resultado),
      audience: asItems(level.paraQuien),
      includes: asItems(level.queIncluye),
      howItWorks: asItems(level.comoFunciona),
      faq: level.faq,
      _status: "published",
    },
  })
  courseIdBySlug.set(level.slug, course.id)

  for (const [moduleIndex, mockModule] of level.modules.entries()) {
    const courseModule = await payload.create({
      collection: "modules",
      data: { title: mockModule.title, course: course.id, sortOrder: moduleIndex + 1 },
    })

    for (const [lessonIndex, mockLesson] of mockModule.lessons.entries()) {
      const kind = mockLesson.kind === "texto" ? "text" : mockLesson.kind
      let documents: string[] = []
      if (kind === "pdf") {
        const pdf = buildSamplePdf(mockLesson.title, [
          {
            heading: mockLesson.title,
            paragraphs: [
              `Guía de consulta del módulo "${mockModule.title}" del nivel ${level.title}.`,
              "Este es un PDF de muestra generado por el seed de desarrollo. En producción, el staff sube el PDF real desde el panel de administración y el alumno lo lee acá, página por página.",
              "El archivo original no se envía nunca al navegador: cada página llega como una imagen con el email del alumno como marca de agua.",
            ],
          },
          {
            heading: "Puntos clave",
            paragraphs: [
              "1. Prepará el área de trabajo antes de abrir cualquier material descartable.",
              "2. Verificá fecha de vencimiento y esterilización de cada insumo.",
              "3. Registrá lote y proveedor de las tintas usadas en cada sesión.",
              "4. Desechá agujas y cartuchos en descartadores rígidos aprobados.",
            ],
          },
          {
            heading: "Notas",
            paragraphs: ["Usá este espacio para anotar tus propias observaciones de la práctica."],
          },
        ])
        const resource = await payload.create({
          collection: "lesson-resources",
          data: { title: mockLesson.title },
          file: { data: pdf, mimetype: "application/pdf", name: `${level.slug}-${mockLesson.slug}.pdf`, size: pdf.length },
        })
        documents = [resource.id]
      }

      const lesson = await payload.create({
        collection: "lessons",
        data: {
          title: mockLesson.title,
          slug: mockLesson.slug,
          module: courseModule.id,
          sortOrder: lessonIndex + 1,
          kind,
          durationSeconds: minutesToSeconds(mockLesson.duration),
          summary:
            kind === "pdf"
              ? `Guía de consulta del módulo "${mockModule.title}". Resume los puntos clave para aplicarlos en el estudio.`
              : `En esta clase de "${mockModule.title}" trabajamos ${mockLesson.title.toLowerCase()} paso a paso, con ejemplos aplicados al trabajo diario en el estudio.`,
          documents,
          _status: "published",
        },
      })
      if (level.slug === "principiante" && demoFirstLessons.length < 2 && kind === "video") {
        demoFirstLessons.push({ lesson: lesson.id, course: course.id, seconds: minutesToSeconds(mockLesson.duration) ?? 600 })
      }
    }
  }
  log(`Curso ${level.title}: ${level.modules.length} módulos`)
}

// --- Productos -------------------------------------------------------------------
for (const [index, product] of mockProducts.entries()) {
  await payload.create({
    collection: "products",
    data: {
      title: product.title,
      slug: product.slug,
      type: product.type === "bundle" ? "bundle" : "single",
      courses: product.levelSlugs.map((slug) => courseIdBySlug.get(slug)!),
      priceCents: PLACEHOLDER_PRICES[product.slug],
      currency: product.currency,
      featured: product.featured,
      isActive: true,
      sortOrder: index + 1,
    },
  })
}
log(`${mockProducts.length} productos (precios provisorios)`)

// --- Alumno de prueba con Principiante y 2 lecciones vistas ------------------
const student = await payload.create({
  collection: "students",
  data: { ...DEMO_STUDENT, activatedAt: new Date().toISOString() },
})
await payload.create({
  collection: "enrollments",
  data: {
    student: student.id,
    course: courseIdBySlug.get("principiante")!,
    status: "active",
    source: "admin_grant",
    grantedAt: new Date().toISOString(),
  },
})
for (const item of demoFirstLessons) {
  await payload.create({
    collection: "lesson-progress",
    data: {
      student: student.id,
      lesson: item.lesson,
      course: item.course,
      status: "completed",
      lastPositionSeconds: item.seconds,
      maxPositionSeconds: item.seconds,
      completedAt: new Date().toISOString(),
      completionSource: "auto",
    },
  })
}
log(`Alumno de prueba: ${DEMO_STUDENT.email} / ${DEMO_STUDENT.password} (Principiante)`)

log("Listo.")
process.exit(0)
}

// Top-level await: `payload run` termina el proceso apenas se resuelve el import.
await main()

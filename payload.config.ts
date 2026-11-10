import path from "path"
import { fileURLToPath } from "url"
import { buildConfig } from "payload"
import { postgresAdapter } from "@payloadcms/db-postgres"
import { lexicalEditor } from "@payloadcms/richtext-lexical"
import { es } from "@payloadcms/translations/languages/es"
import sharp from "sharp"

import { Users } from "./collections/Users"
import { Students } from "./collections/Students"
import { Media } from "./collections/Media"
import { Courses } from "./collections/Courses"
import { Modules } from "./collections/Modules"
import { Lessons } from "./collections/Lessons"
import { VideoAssets } from "./collections/VideoAssets"
import { LessonResources } from "./collections/LessonResources"
import { Products } from "./collections/Products"
import { Orders } from "./collections/Orders"
import { Payments } from "./collections/Payments"
import { Enrollments } from "./collections/Enrollments"
import { LessonProgress } from "./collections/LessonProgress"

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

// Este archivo también lo carga el CLI de Payload (migraciones, seed), fuera
// de Next: por eso lee process.env directo y no importa módulos `server-only`.
const secret = process.env.PAYLOAD_SECRET
if (!secret || secret.length < 32) {
  throw new Error("PAYLOAD_SECRET falta o es muy corto (mínimo 32 caracteres). Ver .env.example.")
}

export default buildConfig({
  // Sin `serverURL` a propósito: Payload lo agrega a su lista CSRF y entonces
  // descarta la cookie en navegaciones que vienen de otro sitio (la vuelta de
  // Google OAuth, un link del email) y el alumno aparecería deslogueado.
  // La protección CSRF la dan la cookie SameSite=Lax y el chequeo de origen
  // de las Server Actions de Next. Ver docs/buenas-practicas.md.
  admin: {
    user: Users.slug,
    meta: { titleSuffix: " · Academia Wanzor Tatt" },
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [
    Courses,
    Modules,
    Lessons,
    VideoAssets,
    LessonResources,
    Media,
    Students,
    Enrollments,
    LessonProgress,
    Products,
    Orders,
    Payments,
    Users,
  ],
  // Panel en español para el staff del cliente.
  i18n: { fallbackLanguage: "es", supportedLanguages: { es } },
  editor: lexicalEditor(),
  secret,
  typescript: {
    outputFile: path.resolve(dirname, "payload-types.ts"),
  },
  db: postgresAdapter({
    idType: "uuid",
    pool: {
      connectionString: process.env.DATABASE_URI || "",
    },
    // Esquema SOLO por migraciones versionadas (migrations/), también en desarrollo.
    push: false,
    migrationDir: path.resolve(dirname, "migrations"),
  }),
  sharp,
  graphQL: { disable: true },
  telemetry: false,
})

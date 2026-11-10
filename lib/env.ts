import "server-only"
import { z } from "zod"

// Variables de entorno validadas. Todo el código de servidor de la app las lee
// desde acá (payload.config.ts y lib/integrations son la excepción: los carga
// también el CLI de Payload, fuera de Next).

const optional = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() ? value.trim() : undefined))

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    NEXT_PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
    DATABASE_URI: z.string().min(1, "Falta DATABASE_URI"),
    PAYLOAD_SECRET: z.string().min(32, "PAYLOAD_SECRET debe tener al menos 32 caracteres"),
    PAYMENT_PROVIDER: z.enum(["dev", "mercadopago"]).default("dev"),
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    RESEND_API_KEY: optional,
    EMAIL_FROM: optional,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && env.PAYMENT_PROVIDER === "dev") {
      ctx.addIssue({ code: "custom", path: ["PAYMENT_PROVIDER"], message: "El simulador de pagos no puede usarse en producción" })
    }
    if (env.NODE_ENV === "production" && !env.RESEND_API_KEY) {
      ctx.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "En producción hace falta RESEND_API_KEY" })
    }
  })

export type Env = z.infer<typeof schema>

let cached: Env | null = null

/** Se valida en el primer uso (no al importar), para no romper el build si falta una variable de runtime. */
export function env(): Env {
  if (cached) return cached
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`).join("\n")
    throw new Error(`Variables de entorno inválidas:\n${issues}`)
  }
  cached = parsed.data
  return cached
}

export const siteUrl = () => env().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")
export const isDevPayments = () => env().PAYMENT_PROVIDER === "dev"
export const isGoogleConfigured = () => Boolean(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET)

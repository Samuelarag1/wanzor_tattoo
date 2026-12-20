"use server"

import { redirect } from "next/navigation"
import { z } from "zod"

import { sendPasswordResetEmail } from "@/features/notifications/emails"
import { getPayloadClient } from "@/lib/payload"

import { endSession, safeNextPath, setSessionCookie } from "./session"

export type FormState = { ok: boolean; error?: string; message?: string } | null

const email = z.string().trim().toLowerCase().email("Ingresá un email válido")
const password = z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(128)

const loginSchema = z.object({ email, password: z.string().min(1, "Ingresá tu contraseña"), next: z.string().optional() })

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const payload = await getPayloadClient()
  try {
    const result = await payload.login({ collection: "students", data: { email: parsed.data.email, password: parsed.data.password } })
    if (!result.token || !result.user) return { ok: false, error: "No pudimos iniciar la sesión. Probá de nuevo." }
    await setSessionCookie(result.token)
    await payload.update({
      collection: "students",
      id: result.user.id,
      data: { lastLoginAt: new Date().toISOString(), activatedAt: result.user.activatedAt ?? new Date().toISOString() },
    })
  } catch (error) {
    const name = error instanceof Error ? error.name : ""
    if (name === "LockedAuth") {
      return { ok: false, error: "Demasiados intentos fallidos. Tu cuenta quedó bloqueada 15 minutos." }
    }
    // Mismo mensaje exista o no la cuenta (no revela qué emails están registrados).
    return {
      ok: false,
      error: "Email o contraseña incorrectos. Si compraste y todavía no creaste tu contraseña, revisá tu email o pedí un link nuevo.",
    }
  }
  redirect(safeNextPath(parsed.data.next))
}

export async function logoutAction() {
  await endSession()
  redirect("/login?salida=1")
}

const resetRequestSchema = z.object({ email })

export async function requestPasswordResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetRequestSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const payload = await getPayloadClient()
  try {
    const token = await payload.forgotPassword({
      collection: "students",
      data: { email: parsed.data.email },
      disableEmail: true,
    })
    if (token) await sendPasswordResetEmail({ to: parsed.data.email, token })
  } catch (error) {
    payload.logger.error({ err: error, msg: "No se pudo generar el link de contraseña" })
  }
  // Siempre la misma respuesta, exista o no la cuenta.
  return { ok: true, message: parsed.data.email }
}

const activateSchema = z
  .object({ token: z.string().min(10, "El link no es válido"), password, confirm: z.string() })
  .refine((data) => data.password === data.confirm, { message: "Las contraseñas no coinciden", path: ["confirm"] })

/** Define la contraseña con el token del email (activación de cuenta o recuperación) y abre la sesión. */
export async function activateAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = activateSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const payload = await getPayloadClient()
  try {
    const result = await payload.resetPassword({
      collection: "students",
      data: { token: parsed.data.token, password: parsed.data.password },
      overrideAccess: true,
    })
    if (!result.token || !result.user) throw new Error("Sin token")
    await setSessionCookie(result.token)
    const now = new Date().toISOString()
    await payload.update({
      collection: "students",
      id: result.user.id as string,
      data: { lastLoginAt: now, activatedAt: (result.user.activatedAt as string | undefined) ?? now },
    })
  } catch {
    return { ok: false, error: "El link venció o ya se usó. Pedí uno nuevo desde \"Recuperar contraseña\"." }
  }
  redirect("/mi-academia?bienvenida=1")
}

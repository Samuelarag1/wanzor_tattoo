import "server-only"
import { cache } from "react"
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { createLocalReq, getFieldsToSign, jwtSign, logoutOperation } from "payload"
import { addSessionToUser, generatePayloadCookie } from "payload/shared"

import { getPayloadClient } from "@/lib/payload"
import type { Student } from "@/payload-types"

export type SessionStudent = Student & { collection: "students" }

/** Usuario de la cookie de sesión de Payload, resuelto una sola vez por request. */
export const getSessionUser = cache(async () => {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await headers() })
  return user ?? null
})

export async function getStudent(): Promise<SessionStudent | null> {
  const user = await getSessionUser()
  return user?.collection === "students" ? (user as SessionStudent) : null
}

/**
 * Exige un alumno logueado. Es el control REAL de las páginas privadas
 * (proxy.ts solo redirige rápido para mejorar la UX).
 */
export async function requireStudent(nextPath = "/mi-academia"): Promise<SessionStudent> {
  const student = await getStudent()
  if (!student) redirect(`/login?next=${encodeURIComponent(nextPath)}`)
  return student
}

/**
 * Solo rutas relativas internas: evita redirecciones abiertas a otros dominios.
 * Los caracteres de control también se rechazan: el navegador los descarta, y
 * "/<tab>/otro.com" termina siendo "//otro.com".
 */
export function safeNextPath(value: unknown, fallback = "/mi-academia") {
  if (typeof value !== "string" || !/^\/(?!\/)[^\\\u0000-\u001f\u007f]*$/.test(value)) return fallback
  // "/.//otro.com" se normaliza a "//otro.com".
  const { pathname, search, hash } = new URL(value, "http://interno")
  return pathname.startsWith("//") ? fallback : `${pathname}${search}${hash}`
}

/** Escribe la cookie de sesión de Payload (HTTP-only) con los mismos atributos que usa Payload. */
export async function setSessionCookie(token: string) {
  const payload = await getPayloadClient()
  const authConfig = payload.collections.students.config.auth
  const cookie = generatePayloadCookie({
    collectionAuthConfig: authConfig,
    cookiePrefix: payload.config.cookiePrefix,
    returnCookieAsObject: true,
    token,
  })
  ;(await cookies()).set(cookie.name, token, {
    domain: authConfig.cookies.domain,
    expires: cookie.expires ? new Date(cookie.expires) : undefined,
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: Boolean(authConfig.cookies.secure),
  })
}

/**
 * Abre una sesión de alumno SIN contraseña, para quien ya se autenticó por
 * otro medio verificado (Google). Reproduce lo que hace el login de Payload:
 * registra la sesión en el documento (revocable), firma el JWT y setea la cookie.
 */
export async function startStudentSession(studentId: string) {
  const payload = await getPayloadClient()
  const collectionConfig = payload.collections.students.config
  const req = await createLocalReq({}, payload)
  // findOne del adaptador devuelve el documento crudo, con `sessions`, como en el login.
  const user = (await payload.db.findOne({ collection: "students", req, where: { id: { equals: studentId } } })) as
    | (Student & Record<string, unknown>)
    | null
  if (!user) throw new Error("Alumno inexistente")
  if (user.lockUntil && new Date(user.lockUntil as string) > new Date()) throw new Error("Cuenta bloqueada temporalmente")

  const { sid } = await addSessionToUser({ collectionConfig, payload, req, user: user as never })
  const fieldsToSign = getFieldsToSign({
    collectionConfig,
    email: user.email,
    sid,
    user: { ...user, collection: "students" } as never,
  })
  const { token } = await jwtSign({
    fieldsToSign,
    secret: payload.secret,
    tokenExpiration: collectionConfig.auth.tokenExpiration,
  })
  await setSessionCookie(token)
}

/** Cierra la sesión actual: la revoca en la base y borra la cookie. */
export async function endSession() {
  const payload = await getPayloadClient()
  const user = await getSessionUser()
  if (user) {
    const req = await createLocalReq({ user }, payload)
    await logoutOperation({ allSessions: false, collection: payload.collections[user.collection], req }).catch(() => null)
  }
  ;(await cookies()).delete(`${payload.config.cookiePrefix}-token`)
}

import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { redirect } from "next/navigation"

import { Notice } from "@/features/auth/components/form-message"
import { GoogleButton } from "@/features/auth/components/google-button"
import { LoginForm } from "@/features/auth/components/login-form"
import { getStudent, safeNextPath } from "@/features/auth/session"
import { isGoogleConfigured } from "@/lib/env"
import { siteConfig } from "@/lib/site"

export const metadata: Metadata = {
  title: "Ingresar",
  robots: { index: false, follow: false },
}

type SearchParams = Promise<{ email?: string; next?: string; error?: string; salida?: string }>

const errorMessages: Record<string, string> = {
  google_cancelado: "Cancelaste el ingreso con Google.",
  google_sesion_vencida: "El ingreso con Google tardó demasiado. Probá de nuevo.",
  google_email_no_verificado: "Tu cuenta de Google no tiene el email verificado.",
  google_cuenta_en_uso: "Ese email ya está vinculado a otra cuenta de Google. Ingresá con tu contraseña.",
  google_no_configurado: "El ingreso con Google todavía no está habilitado.",
  google_error: "No pudimos completar el ingreso con Google. Probá de nuevo.",
}

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const { email, next, error, salida } = await searchParams
  const nextPath = safeNextPath(next)
  if (await getStudent()) redirect(nextPath)

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden lg:block">
        <Image src="/profile-2.png" alt="" fill priority sizes="50vw" className="object-cover" style={{ objectPosition: "50% 35%" }} />
        <div className="absolute inset-0 bg-gradient-to-r from-background/30 via-background/40 to-background" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-background/40" />
        <div className="absolute bottom-16 left-14 right-14">
          <p className="text-xs uppercase tracking-[0.4em] text-accent">Academia {siteConfig.brandName}</p>
          <p className="mt-4 font-heading text-5xl font-bold uppercase leading-[0.95] tracking-tight text-foreground">
            Mejorar no es
            <br />
            <span className="text-accent">casualidad</span>
          </p>
        </div>
      </div>

      <div className="flex flex-col justify-center px-6 py-16 sm:px-16">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" className="font-heading text-2xl font-bold uppercase tracking-wider text-foreground">
            {siteConfig.brandName}
          </Link>

          <h1 className="mt-16 font-heading text-4xl font-bold uppercase tracking-tight text-foreground">Ingresar</h1>
          <p className="mt-3 text-sm text-muted-foreground">Entrá a tu panel para continuar tus cursos.</p>

          <div className="mt-10 space-y-6">
            {salida && <Notice>Cerraste la sesión.</Notice>}
            {error && errorMessages[error] && (
              <p role="alert" className="border border-red-500/30 bg-red-500/[0.06] px-4 py-3 text-sm text-red-200">
                {errorMessages[error]}
              </p>
            )}

            <GoogleButton next={nextPath} email={email} enabled={isGoogleConfigured()} />

            <div className="flex items-center gap-4 text-[10px] font-semibold uppercase tracking-[0.3em] text-muted-foreground">
              <span className="h-px flex-1 bg-border" />o con tu email
              <span className="h-px flex-1 bg-border" />
            </div>

            <LoginForm defaultEmail={email} next={nextPath} />
          </div>

          <p className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">
            ¿Todavía no sos alumno?{" "}
            <Link href="/academia" className="text-foreground underline decoration-accent/50 underline-offset-4 hover:text-accent">
              Conocé la Academia
            </Link>
          </p>
        </div>
      </div>
    </main>
  )
}

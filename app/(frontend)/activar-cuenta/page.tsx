import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, KeyRound } from "lucide-react"

import { ActivateForm } from "@/features/auth/components/activate-form"
import { siteConfig } from "@/lib/site"

export const metadata: Metadata = {
  title: "Crear contraseña",
  robots: { index: false, follow: false },
}

type SearchParams = Promise<{ token?: string }>

// Llega desde el email de acceso (compra aprobada) o desde "recuperar contraseña".
export default async function ActivarCuentaPage({ searchParams }: { searchParams: SearchParams }) {
  const { token } = await searchParams

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm">
        <Link href="/" className="font-heading text-2xl font-bold uppercase tracking-wider text-foreground">
          {siteConfig.brandName}
        </Link>

        <div className="mt-16">
          <span className="flex h-14 w-14 items-center justify-center border border-accent/50 bg-accent/10">
            <KeyRound className="h-6 w-6 text-accent" />
          </span>
          <h1 className="mt-8 font-heading text-4xl font-bold uppercase tracking-tight text-foreground">Creá tu contraseña</h1>
          {token ? (
            <>
              <p className="mt-3 text-sm text-muted-foreground">Con tu email y esta contraseña vas a entrar a Mi Academia.</p>
              <div className="mt-10">
                <ActivateForm token={token} />
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              El link está incompleto. Abrilo de nuevo desde el email o{" "}
              <Link href="/recuperar-contrasena" className="text-foreground underline decoration-accent/50 underline-offset-4">
                pedí uno nuevo
              </Link>
              .
            </p>
          )}
        </div>

        <Link
          href="/login"
          className="mt-10 inline-flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a ingresar
        </Link>
      </div>
    </main>
  )
}

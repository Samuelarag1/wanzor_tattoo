import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { ResetRequestForm } from "@/features/auth/components/reset-request-form"
import { siteConfig } from "@/lib/site"

export const metadata: Metadata = {
  title: "Recuperar contraseña",
  robots: { index: false, follow: false },
}

type SearchParams = Promise<{ email?: string }>

export default async function RecuperarContrasenaPage({ searchParams }: { searchParams: SearchParams }) {
  const { email } = await searchParams
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm">
        <Link href="/" className="font-heading text-2xl font-bold uppercase tracking-wider text-foreground">
          {siteConfig.brandName}
        </Link>

        <div className="mt-16">
          <ResetRequestForm defaultEmail={email} />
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

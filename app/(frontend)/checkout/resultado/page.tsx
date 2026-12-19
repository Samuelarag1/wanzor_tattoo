import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowRight, Check, Clock, Inbox, Mail, XCircle } from "lucide-react"

import { CheckoutSteps } from "@/components/academia/checkout-steps"
import { Footer } from "@/components/footer"
import { Navbar } from "@/components/navbar"
import { GoogleButton } from "@/features/auth/components/google-button"
import { getStudent } from "@/features/auth/session"
import { findOrder, getSnapshot } from "@/features/checkout/queries"
import { env, isGoogleConfigured } from "@/lib/env"
import { relId } from "@/lib/rel-id"
import type { Order } from "@/payload-types"

export const metadata: Metadata = {
  title: "Estado de tu compra",
  robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

type SearchParams = Promise<{ orden?: string }>

const maskEmail = (email: string) => {
  const [user, domain] = email.split("@")
  return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`
}

const closedCopy: Record<Exclude<Order["status"], "pending" | "paid">, { title: string; text: string; retry: boolean }> = {
  failed: { title: "El pago no se completó", text: "No se realizó ningún cobro. Podés intentarlo de nuevo con otro medio de pago.", retry: true },
  expired: { title: "La orden venció", text: "No se realizó ningún cobro. Podés empezar la compra de nuevo.", retry: true },
  refunded: { title: "Te devolvimos el pago", text: "Esta compra fue reembolsada y el acceso que otorgaba se dio de baja.", retry: false },
  needs_review: { title: "Estamos revisando tu pago", text: "Recibimos tu pago pero necesitamos revisarlo. Te escribimos apenas esté listo.", retry: false },
}

// Vuelta del checkout. Muestra el estado que tiene la orden EN LA BASE: esta
// página no aprueba ni habilita nada (eso lo hace el cumplimiento del webhook).
// Cualquiera con el link puede abrirla: no debe incluir el email completo, ni en los links.
export default async function CheckoutResultPage({ searchParams }: { searchParams: SearchParams }) {
  const { orden } = await searchParams
  const order = await findOrder(orden)
  if (!order) notFound()

  const snapshot = getSnapshot(order)
  const student = await getStudent()
  const isOwner = Boolean(student && student.id === relId(order.student))
  const isDev = env().NODE_ENV !== "production"

  if (order.status === "pending") {
    return (
      <Shell step={1}>
        <meta httpEquiv="refresh" content="4" />
        <StatusIcon tone="pending" />
        <h1 className="mt-8 font-heading text-5xl font-bold uppercase leading-[0.95] tracking-tight text-foreground">Confirmando tu pago</h1>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground">
          Estamos esperando la confirmación de Mercado Pago. Esta página se actualiza sola; también te avisamos por email.
        </p>
      </Shell>
    )
  }

  if (order.status !== "paid") {
    const copy = closedCopy[order.status]
    return (
      <Shell step={1}>
        <StatusIcon tone="error" />
        <h1 className="mt-8 font-heading text-5xl font-bold uppercase leading-[0.95] tracking-tight text-foreground">
          {copy.title}
        </h1>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground">
          {copy.text}
        </p>
        {copy.retry && (
          <Link
            href={`/checkout/${snapshot.productSlug}`}
            className="mt-10 inline-flex items-center justify-center gap-3 bg-accent px-10 py-4 text-xs font-bold uppercase tracking-[0.2em] text-accent-foreground transition-opacity hover:opacity-90"
          >
            Intentar de nuevo
          </Link>
        )}
      </Shell>
    )
  }

  return (
    <Shell step={3}>
      <div className="grid gap-12 lg:grid-cols-[1fr_1fr] lg:items-start">
        <div>
          <StatusIcon tone="ok" />
          <h1 className="mt-8 font-heading text-5xl font-bold uppercase leading-[0.95] tracking-tight text-foreground md:text-6xl">
            ¡Pago aprobado!
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            Ya tenés acceso a <span className="text-foreground">{snapshot.productTitle}</span>.{" "}
            {isOwner ? "Se sumó a tu cuenta." : <>Te enviamos un email a <span className="text-foreground">{maskEmail(order.email)}</span> para crear tu contraseña.</>}
          </p>

          <ul className="mt-8 space-y-3 border-y border-border py-6 text-sm">
            {["Pago confirmado", "Cuenta de alumno lista", "Acceso asignado", ...(order.accessEmailSentAt ? ["Email de acceso enviado"] : [])].map((item) => (
              <li key={item} className="flex items-center gap-3 text-foreground/90">
                <Check className="h-4 w-4 text-accent" strokeWidth={2.5} />
                {item}
              </li>
            ))}
          </ul>

          {isOwner ? (
            <Link
              href="/mi-academia"
              className="group mt-10 inline-flex items-center justify-center gap-3 bg-accent px-10 py-4 text-xs font-bold uppercase tracking-[0.2em] text-accent-foreground transition-opacity hover:opacity-90"
            >
              Ir a Mi Academia
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          ) : (
            <div className="mt-10 max-w-sm space-y-4">
              <GoogleButton next="/mi-academia" enabled={isGoogleConfigured()} />
              <Link
                href="/login"
                className="flex w-full items-center justify-center gap-3 bg-accent py-4 text-xs font-bold uppercase tracking-[0.2em] text-accent-foreground transition-opacity hover:opacity-90"
              >
                Ya creé mi contraseña · Ingresar
              </Link>
            </div>
          )}
        </div>

        <div className="border border-border bg-card p-8">
          <span className="flex h-12 w-12 items-center justify-center border border-accent/30 bg-accent/10">
            <Mail className="h-5 w-5 text-accent" />
          </span>
          <p className="mt-5 font-heading text-2xl font-bold uppercase tracking-tight text-foreground">Revisá tu email</p>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            El asunto es &quot;Tu acceso a la Academia&quot;. Si no lo ves en unos minutos, revisá spam o pedí un link nuevo desde{" "}
            <Link href="/recuperar-contrasena" className="text-foreground underline decoration-accent/50 underline-offset-4">
              recuperar contraseña
            </Link>
            .
          </p>
          {isDev && (
            <Link
              href="/dev/correos"
              className="mt-6 inline-flex items-center gap-2 border border-sky-400/30 bg-sky-400/10 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.15em] text-sky-200 hover:bg-sky-400/20"
            >
              <Inbox className="h-4 w-4" /> Abrir bandeja de desarrollo
            </Link>
          )}
        </div>
      </div>
    </Shell>
  )
}

function Shell({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <main className="pb-28 pt-32">
        <div className="mx-auto max-w-5xl px-6">
          <CheckoutSteps current={step} />
          <div className="mt-16">{children}</div>
        </div>
      </main>
      <Footer />
    </>
  )
}

function StatusIcon({ tone }: { tone: "ok" | "pending" | "error" }) {
  const Icon = tone === "ok" ? Check : tone === "pending" ? Clock : XCircle
  return (
    <span
      className={`flex h-16 w-16 items-center justify-center border ${
        tone === "error" ? "border-red-500/40 bg-red-500/10" : "border-accent/50 bg-accent/10"
      }`}
    >
      <Icon className={`h-8 w-8 ${tone === "error" ? "text-red-400" : "text-accent"} ${tone === "pending" ? "animate-pulse" : ""}`} strokeWidth={2.5} />
    </span>
  )
}

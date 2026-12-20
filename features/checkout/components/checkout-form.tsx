"use client"

import { useActionState, useState } from "react"
import { Lock, ShieldCheck } from "lucide-react"

import type { FormState } from "@/features/auth/actions"
import { FormError } from "@/features/auth/components/form-message"

export function CheckoutForm({
  action,
  defaultName,
  defaultEmail,
  emailLocked,
  disabled,
  devPayments,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>
  defaultName?: string
  defaultEmail?: string
  emailLocked: boolean
  disabled: boolean
  devPayments: boolean
}) {
  const [state, formAction, pending] = useActionState(action, null)
  // Controlados: React 19 resetea los campos no controlados después de cada acción.
  const [name, setName] = useState(defaultName ?? "")
  const [email, setEmail] = useState(defaultEmail ?? "")
  const inputClass =
    "mt-2 w-full border border-border bg-background px-4 py-3.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-accent read-only:opacity-70"

  return (
    <form action={formAction} className="space-y-10">
      <fieldset>
        <legend className="font-heading text-xl font-bold uppercase tracking-tight text-foreground">1 · Tus datos</legend>
        <p className="mt-2 text-sm text-muted-foreground">
          {emailLocked
            ? "La compra se suma a tu cuenta actual."
            : "Con este email se crea tu cuenta y te llega el acceso. Después podés entrar también con Google."}
        </p>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <label className="block">
            <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">Nombre</span>
            <input name="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Tu nombre" autoComplete="name" required minLength={2} className={inputClass} />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">Email</span>
            <input
              name="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              readOnly={emailLocked}
              placeholder="tu@email.com"
              autoComplete="email"
              required
              className={inputClass}
            />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-heading text-xl font-bold uppercase tracking-tight text-foreground">2 · Medio de pago</legend>
        <label className="mt-6 flex cursor-pointer items-center justify-between gap-4 border border-accent/60 bg-accent/[0.05] p-5">
          <span className="flex items-center gap-4">
            <input type="radio" name="medio" value="mercadopago" defaultChecked className="h-4 w-4 accent-[oklch(0.75_0.08_85)]" />
            <span>
              <span className="block text-sm font-semibold text-foreground">Mercado Pago</span>
              <span className="block text-xs text-muted-foreground">Tarjeta de crédito, débito o dinero en cuenta</span>
            </span>
          </span>
          <ShieldCheck className="h-5 w-5 text-accent" />
        </label>
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" />
          {devPayments
            ? "Desarrollo: el pago se confirma en un simulador local, sin cobrar."
            : "Vas a completar el pago en el sitio seguro de Mercado Pago."}
        </p>
      </fieldset>

      <FormError state={state} />

      <button
        type="submit"
        disabled={pending || disabled}
        className="flex w-full items-center justify-center gap-3 bg-accent py-5 text-sm font-bold uppercase tracking-[0.2em] text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:px-14"
      >
        {pending ? "Preparando el pago…" : disabled ? "Próximamente" : "Pagar con Mercado Pago"}
      </button>
    </form>
  )
}

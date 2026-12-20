"use client"

import { useActionState, useState } from "react"
import { MailCheck } from "lucide-react"

import { requestPasswordResetAction } from "@/features/auth/actions"

import { FormError } from "./form-message"

export function ResetRequestForm({ defaultEmail }: { defaultEmail?: string }) {
  const [state, formAction, pending] = useActionState(requestPasswordResetAction, null)
  const [email, setEmail] = useState(defaultEmail ?? "")

  if (state?.ok) {
    return (
      <div>
        <span className="flex h-14 w-14 items-center justify-center border border-accent/50 bg-accent/10">
          <MailCheck className="h-6 w-6 text-accent" />
        </span>
        <h1 className="mt-8 font-heading text-4xl font-bold uppercase tracking-tight text-foreground">Revisá tu email</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Si <span className="text-foreground">{state.message}</span> tiene una cuenta, te enviamos un link para crear una contraseña
          nueva. Vence en 48 horas.
        </p>
      </div>
    )
  }

  return (
    <div>
      <h1 className="font-heading text-4xl font-bold uppercase tracking-tight text-foreground">Recuperar contraseña</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Ingresá el email con el que compraste. También sirve si nunca creaste tu contraseña.
      </p>
      <form action={formAction} className="mt-10 space-y-6">
        <label className="block">
          <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">Email</span>
          <input
            type="email"
            name="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            placeholder="tu@email.com"
            className="mt-2 w-full border border-border bg-background px-4 py-3.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-accent"
          />
        </label>
        <FormError state={state} />
        <button
          type="submit"
          disabled={pending}
          className="flex w-full items-center justify-center bg-accent py-4 text-xs font-bold uppercase tracking-[0.2em] text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-70"
        >
          {pending ? "Enviando…" : "Enviar link"}
        </button>
      </form>
    </div>
  )
}

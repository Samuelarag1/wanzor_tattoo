"use client"

import { useActionState, useState } from "react"
import { ArrowRight, Eye, EyeOff } from "lucide-react"

import { activateAccountAction } from "@/features/auth/actions"

import { FormError } from "./form-message"

export function ActivateForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(activateAccountAction, null)
  const [show, setShow] = useState(false)
  const inputClass =
    "w-full border border-border bg-background px-4 py-3.5 pr-12 text-sm text-foreground outline-none transition-colors focus:border-accent"

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="token" value={token} />
      <label className="block">
        <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">Nueva contraseña</span>
        <span className="relative mt-2 block">
          <input type={show ? "text" : "password"} name="password" minLength={8} autoComplete="new-password" required className={inputClass} />
          <button
            type="button"
            onClick={() => setShow((value) => !value)}
            aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </span>
        <span className="mt-2 block text-[11px] text-muted-foreground">Mínimo 8 caracteres.</span>
      </label>
      <label className="block">
        <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">Repetir contraseña</span>
        <input type={show ? "text" : "password"} name="confirm" minLength={8} autoComplete="new-password" required className={`mt-2 ${inputClass}`} />
      </label>

      <FormError state={state} />

      <button
        type="submit"
        disabled={pending}
        className="group flex w-full items-center justify-center gap-3 bg-accent py-4 text-xs font-bold uppercase tracking-[0.2em] text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-70"
      >
        {pending ? "Guardando…" : "Crear contraseña y entrar"}
        {!pending && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
      </button>
    </form>
  )
}

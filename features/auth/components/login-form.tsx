"use client"

import { useActionState, useState } from "react"
import Link from "next/link"
import { ArrowRight, Eye, EyeOff } from "lucide-react"

import { loginAction } from "@/features/auth/actions"

import { FormError } from "./form-message"

export function LoginForm({ defaultEmail, next }: { defaultEmail?: string; next?: string }) {
  const [state, formAction, pending] = useActionState(loginAction, null)
  const [showPassword, setShowPassword] = useState(false)
  // Controlado: React 19 resetea los campos no controlados después de cada acción.
  const [email, setEmail] = useState(defaultEmail ?? "")

  return (
    <form action={formAction} className="space-y-6">
      {next && <input type="hidden" name="next" value={next} />}
      <label className="block">
        <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">Email</span>
        <input
          type="email"
          name="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
          className="mt-2 w-full border border-border bg-background px-4 py-3.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
        />
      </label>

      <label className="block">
        <span className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">Contraseña</span>
          <Link href="/recuperar-contrasena" className="text-[11px] text-muted-foreground transition-colors hover:text-accent">
            ¿Olvidaste tu contraseña?
          </Link>
        </span>
        <span className="relative mt-2 block">
          <input
            type={showPassword ? "text" : "password"}
            name="password"
            autoComplete="current-password"
            required
            className="w-full border border-border bg-background px-4 py-3.5 pr-12 text-sm text-foreground outline-none transition-colors focus:border-accent"
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </span>
      </label>

      <FormError state={state} />

      <button
        type="submit"
        disabled={pending}
        className="group flex w-full items-center justify-center gap-3 bg-accent py-4 text-xs font-bold uppercase tracking-[0.2em] text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-70"
      >
        {pending ? "Ingresando…" : "Ingresar"}
        {!pending && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
      </button>
    </form>
  )
}

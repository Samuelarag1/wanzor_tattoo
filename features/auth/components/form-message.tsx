import { AlertCircle } from "lucide-react"

import type { FormState } from "@/features/auth/actions"

export function FormError({ state }: { state: FormState }) {
  if (!state || state.ok || !state.error) return null
  return (
    <p role="alert" className="flex items-start gap-3 border border-red-500/30 bg-red-500/[0.06] px-4 py-3 text-sm leading-relaxed text-red-200">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
      {state.error}
    </p>
  )
}

export function Notice({ children }: { children: React.ReactNode }) {
  return <p className="border border-accent/30 bg-accent/[0.06] px-4 py-3 text-sm leading-relaxed text-foreground">{children}</p>
}

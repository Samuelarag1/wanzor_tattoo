"use client"

import { useOptimistic, useTransition } from "react"
import { usePathname } from "next/navigation"
import { CheckCircle2, Circle } from "lucide-react"

import { toggleLessonCompletedAction } from "@/features/learning/actions"

export function CompleteLessonButton({ lessonId, completed }: { lessonId: string; completed: boolean }) {
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()
  const [optimistic, setOptimistic] = useOptimistic(completed)

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          setOptimistic(!optimistic)
          await toggleLessonCompletedAction({ lessonId, completed: !optimistic, path: pathname })
        })
      }
      className={`inline-flex shrink-0 items-center gap-2.5 border px-5 py-3 text-xs font-bold uppercase tracking-[0.2em] transition-colors disabled:opacity-70 ${
        optimistic ? "border-accent bg-accent/10 text-accent" : "border-foreground/20 text-foreground hover:border-accent/50"
      }`}
    >
      {optimistic ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
      {optimistic ? "Completada" : "Marcar como completada"}
    </button>
  )
}

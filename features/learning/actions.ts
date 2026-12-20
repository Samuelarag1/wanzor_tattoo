"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { getStudent } from "@/features/auth/session"

import { setLessonCompleted } from "./progress"

const schema = z.object({ lessonId: z.string().uuid(), completed: z.boolean(), path: z.string().startsWith("/mi-academia") })

export async function toggleLessonCompletedAction(input: { lessonId: string; completed: boolean; path: string }) {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { ok: false as const }
  const student = await getStudent()
  if (!student) return { ok: false as const }
  const result = await setLessonCompleted(student.id, parsed.data.lessonId, parsed.data.completed)
  if (result.ok) revalidatePath(parsed.data.path)
  return result
}

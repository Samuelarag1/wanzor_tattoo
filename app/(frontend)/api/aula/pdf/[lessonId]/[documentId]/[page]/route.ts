import { z } from "zod"

import { getStudent } from "@/features/auth/session"
import { getAccessibleDocument, readDocumentBytes } from "@/features/learning/documents"
import { renderPdfPage } from "@/lib/pdf/render"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const paramsSchema = z.object({
  lessonId: z.string().uuid(),
  documentId: z.string().uuid(),
  page: z.coerce.number().int().min(1).max(2000),
})

const noStore = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Robots-Tag": "noindex",
}

// Una página del PDF como imagen con marca de agua. El PDF original nunca
// se envía al navegador. Sesión + inscripción + pertenencia a la lección.
export async function GET(request: Request, { params }: { params: Promise<{ lessonId: string; documentId: string; page: string }> }) {
  const parsed = paramsSchema.safeParse(await params)
  if (!parsed.success) return new Response(null, { status: 404, headers: noStore })

  // Disuasivo: la imagen solo se sirve embebida en el visor, no abierta como página.
  if (request.headers.get("sec-fetch-dest") === "document") return new Response(null, { status: 403, headers: noStore })

  const student = await getStudent()
  if (!student) return new Response(null, { status: 401, headers: noStore })

  const { lessonId, documentId, page } = parsed.data
  const doc = await getAccessibleDocument(student.id, lessonId, documentId)
  if (!doc) return new Response(null, { status: 404, headers: noStore })

  try {
    const bytes = await readDocumentBytes(doc)
    const date = new Date().toLocaleDateString("es-AR")
    const rendered = await renderPdfPage(bytes, page, { targetWidth: 1400, watermark: `${student.email} · ${date}` })
    return new Response(new Uint8Array(rendered.image), {
      headers: { ...noStore, "Content-Type": "image/webp", "Content-Disposition": "inline" },
    })
  } catch (error) {
    if (error instanceof RangeError) return new Response(null, { status: 404, headers: noStore })
    console.error("[aula/pdf] no se pudo renderizar la página", error)
    return new Response(null, { status: 500, headers: noStore })
  }
}

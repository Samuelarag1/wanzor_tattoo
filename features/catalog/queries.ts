import "server-only"

import { getPayloadClient } from "@/lib/payload"
import type { Course, Media, Product } from "@/payload-types"

// Consultas PÚBLICAS: solo campos de venta (nunca cuerpo de lecciones, videos ni PDFs).

export type ProductDTO = {
  id: string
  slug: string
  title: string
  type: Product["type"]
  priceCents: number | null
  currency: Product["currency"]
  isPurchasable: boolean
  courses: { id: string; slug: string; title: string; image: { src: string; position: string } | null }[]
  stats: { lessons: number; minutes: number }
}

export const mediaUrl = (media: string | Media | null | undefined) =>
  media && typeof media === "object" && media.url ? media.url : null

export function courseImage(course: Pick<Course, "coverImage" | "coverPosition">) {
  const src = mediaUrl(course.coverImage)
  return src ? { src, position: course.coverPosition || "50% 50%" } : null
}

export async function getProductBySlug(slug: string): Promise<ProductDTO | null> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: "products",
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 2,
    overrideAccess: false,
  })
  const product = docs[0]
  if (!product) return null

  const courses = (product.courses ?? []).filter((course): course is Course => typeof course === "object")
  const lessons = courses.length
    ? await payload.find({
        collection: "lessons",
        where: {
          and: [{ course: { in: courses.map((course) => course.id) } }, { _status: { equals: "published" } }, { archivedAt: { exists: false } }],
        },
        select: { durationSeconds: true },
        pagination: false,
        depth: 0,
      })
    : { docs: [] }

  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    type: product.type,
    priceCents: product.priceCents ?? null,
    currency: product.currency,
    isPurchasable: Boolean(product.isActive && product.priceCents && product.priceCents > 0 && courses.length > 0),
    courses: courses.map((course) => ({ id: course.id, slug: course.slug, title: course.title, image: courseImage(course) })),
    stats: {
      lessons: lessons.docs.length,
      minutes: Math.round(lessons.docs.reduce((total, lesson) => total + (lesson.durationSeconds ?? 0), 0) / 60),
    },
  }
}

export function formatPrice(priceCents: number | null, currency: string) {
  if (priceCents == null) return "Próximamente"
  const amount = priceCents / 100
  return `${currency} ${amount.toLocaleString("es-AR", { minimumFractionDigits: amount % 1 ? 2 : 0, maximumFractionDigits: 2 })}`
}

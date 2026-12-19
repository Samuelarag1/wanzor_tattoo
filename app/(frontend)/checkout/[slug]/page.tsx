import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Check } from "lucide-react"

import { CheckoutSteps } from "@/components/academia/checkout-steps"
import { Footer } from "@/components/footer"
import { Navbar } from "@/components/navbar"
import { getStudent } from "@/features/auth/session"
import { formatPrice, getProductBySlug } from "@/features/catalog/queries"
import { createCheckoutAction } from "@/features/checkout/actions"
import { CheckoutForm } from "@/features/checkout/components/checkout-form"
import { isDevPayments } from "@/lib/env"
import { bundleImage } from "@/lib/mock/academia"

type Params = Promise<{ slug: string }>

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
}

// Paso "Compra". El precio y los cursos se leen de la base; el formulario
// solo aporta nombre y email. La cuenta y el acceso se crean recién cuando
// el proveedor confirma el pago (features/checkout/fulfillment.ts).
export default async function CheckoutPage({ params }: { params: Params }) {
  const { slug } = await params
  const [product, student] = await Promise.all([getProductBySlug(slug), getStudent()])
  if (!product) notFound()

  const isBundle = product.type === "bundle"
  const firstImage = product.courses[0]?.image
  const cover = isBundle || !firstImage ? bundleImage : { src: firstImage.src, position: firstImage.position }

  return (
    <>
      <Navbar />
      <main className="pb-28 pt-32">
        <div className="mx-auto max-w-6xl px-6">
          <Link
            href={`/academia/${product.slug}`}
            className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver a {product.title}
          </Link>

          <h1 className="mt-8 font-heading text-4xl font-bold uppercase tracking-tight text-foreground md:text-6xl">Finalizar compra</h1>

          <CheckoutSteps current={0} />

          <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_400px]">
            <CheckoutForm
              action={createCheckoutAction.bind(null, product.slug)}
              defaultName={student?.name ?? undefined}
              defaultEmail={student?.email}
              emailLocked={Boolean(student)}
              disabled={!product.isPurchasable}
              devPayments={isDevPayments()}
            />

            <aside className="h-fit border border-border bg-card lg:sticky lg:top-28">
              <div className="relative aspect-[16/9] w-full overflow-hidden">
                <Image src={cover.src} alt={product.title} fill sizes="400px" className="object-cover" style={{ objectPosition: cover.position }} />
                <div className="absolute inset-0 bg-gradient-to-t from-card to-transparent" />
              </div>
              <div className="p-7">
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-accent">Tu pedido</p>
                <p className="mt-2 font-heading text-2xl font-bold uppercase tracking-tight text-foreground">{product.title}</p>
                <ul className="mt-5 space-y-2.5 text-sm text-muted-foreground">
                  {product.courses.map((course) => (
                    <li key={course.id} className="flex items-center gap-3">
                      <Check className="h-4 w-4 text-accent" strokeWidth={2.5} />
                      Nivel {course.title}
                    </li>
                  ))}
                  <li className="flex items-center gap-3">
                    <Check className="h-4 w-4 text-accent" strokeWidth={2.5} />
                    {product.stats.lessons} lecciones · ~{product.stats.minutes} min de video
                  </li>
                </ul>
                <div className="mt-6 flex items-end justify-between border-t border-border pt-5">
                  <span className="text-xs uppercase tracking-widest text-muted-foreground">Total</span>
                  <span className="font-heading text-3xl font-bold text-foreground">{formatPrice(product.priceCents, product.currency)}</span>
                </div>
                {isDevPayments() && product.priceCents != null && (
                  <p className="mt-3 text-[11px] text-muted-foreground">Precio provisorio de desarrollo.</p>
                )}
              </div>
            </aside>
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}

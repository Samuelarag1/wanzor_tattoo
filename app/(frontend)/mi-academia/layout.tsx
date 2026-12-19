import type { Metadata } from "next"

import { ContentShield } from "@/components/academia/content-shield"

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

// Área privada. Cada página llama a requireStudent() (el layout no se vuelve
// a ejecutar en la navegación entre páginas, así que no alcanza para proteger).
export default function MiAcademiaLayout({ children }: { children: React.ReactNode }) {
  return <ContentShield>{children}</ContentShield>
}

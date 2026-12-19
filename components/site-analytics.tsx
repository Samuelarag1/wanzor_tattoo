"use client"

import { Analytics } from "@vercel/analytics/next"

// Parámetros que no pueden salir hacia un tercero: el token de activación
// permite definir la contraseña de una cuenta; el resto son datos personales.
const PRIVATE_PARAMS = ["token", "email", "orden", "code", "state"]

export function SiteAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => {
        const url = new URL(event.url)
        PRIVATE_PARAMS.forEach((param) => url.searchParams.delete(param))
        return { ...event, url: url.toString() }
      }}
    />
  )
}

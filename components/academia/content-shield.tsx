"use client"

import { useEffect } from "react"

/**
 * Capa DISUASIVA del aula. Bloquea el menú contextual, arrastrar, seleccionar,
 * copiar, imprimir, guardar y los atajos de las herramientas de desarrollo.
 *
 * Importante: ningún sitio puede impedir que alguien abra la consola desde el
 * menú del navegador. La protección real está en el servidor (tokens de video
 * firmados y de vida corta, PDFs que nunca salen del servidor, marca de agua
 * con el email del alumno). Esto solo sube la barrera para el usuario común.
 */
export function ContentShield({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const isEditable = (target: EventTarget | null) =>
      target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))

    const block = (event: Event) => {
      if (!isEditable(event.target)) event.preventDefault()
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      const mod = event.ctrlKey || event.metaKey
      const devtools =
        key === "f12" ||
        (mod && event.shiftKey && ["i", "j", "c", "k"].includes(key)) || // Chrome/Edge/Firefox (Ctrl/Cmd+Shift)
        (event.metaKey && event.altKey && ["i", "j", "c", "u"].includes(key)) // Safari/Chrome en macOS (Cmd+Opt)
      const saveOrSource = mod && ["s", "u", "p"].includes(key)
      const copy = mod && ["c", "x", "a"].includes(key) && !isEditable(event.target)
      if (devtools || saveOrSource || copy) {
        event.preventDefault()
        event.stopPropagation()
      }
    }

    document.addEventListener("contextmenu", block)
    document.addEventListener("dragstart", block)
    document.addEventListener("selectstart", block)
    document.addEventListener("copy", block)
    document.addEventListener("cut", block)
    window.addEventListener("keydown", onKeyDown, { capture: true })
    return () => {
      document.removeEventListener("contextmenu", block)
      document.removeEventListener("dragstart", block)
      document.removeEventListener("selectstart", block)
      document.removeEventListener("copy", block)
      document.removeEventListener("cut", block)
      window.removeEventListener("keydown", onKeyDown, { capture: true })
    }
  }, [])

  return <div className="protected-content">{children}</div>
}

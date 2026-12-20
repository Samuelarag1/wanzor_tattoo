"use client"

import { useEffect, useRef, useState } from "react"
import { FileText, Lock, Minus, Plus } from "lucide-react"

/**
 * Visor de PDF de solo lectura. No recibe el PDF: muestra imágenes de cada
 * página que el servidor genera con la marca de agua del alumno. Sin botón
 * de descarga, sin texto seleccionable y sin impresión (ver globals.css).
 */
export function PdfViewer({
  lessonId,
  documentId,
  title,
  pageCount,
}: {
  lessonId: string
  documentId: string
  title: string
  pageCount: number
}) {
  const [zoom, setZoom] = useState(1)
  const [current, setCurrent] = useState(1)
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = container.current
    if (!root) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setCurrent(Number((entry.target as HTMLElement).dataset.page))
        }
      },
      { root, threshold: 0.5 },
    )
    root.querySelectorAll("[data-page]").forEach((element) => observer.observe(element))
    return () => observer.disconnect()
  }, [pageCount])

  const pages = Array.from({ length: Math.max(pageCount, 0) }, (_, index) => index + 1)

  return (
    <div className="flex w-full flex-col border border-border bg-card">
      <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3">
        <p className="flex min-w-0 items-center gap-3 text-sm text-foreground">
          <FileText className="h-4 w-4 shrink-0 text-accent" />
          <span className="truncate">{title}</span>
        </p>
        <div className="flex shrink-0 items-center gap-4">
          <span className="hidden items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground sm:flex">
            <Lock className="h-3 w-3" /> Solo lectura
          </span>
          <span className="text-xs tabular-nums text-muted-foreground">
            {pageCount ? `${current} / ${pageCount}` : "—"}
          </span>
          <div className="flex items-center border border-border">
            <button
              type="button"
              aria-label="Alejar"
              onClick={() => setZoom((value) => Math.max(0.6, +(value - 0.2).toFixed(1)))}
              className="p-2 text-muted-foreground hover:text-foreground"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-11 text-center text-[11px] tabular-nums text-muted-foreground">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              aria-label="Acercar"
              onClick={() => setZoom((value) => Math.min(2, +(value + 0.2).toFixed(1)))}
              className="p-2 text-muted-foreground hover:text-foreground"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div ref={container} className="max-h-[80vh] overflow-auto bg-[#1b1b1b] px-4 py-6">
        {pages.length === 0 ? (
          <p className="py-20 text-center text-sm text-muted-foreground">Este PDF todavía no está disponible.</p>
        ) : (
          <div className="mx-auto space-y-5" style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: zoom > 1 ? "none" : "900px" }}>
            {pages.map((page) => (
              <div
                key={page}
                data-page={page}
                className="relative w-full select-none bg-white shadow-2xl shadow-black/60"
                style={{ aspectRatio: "612 / 792" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada generada por request */}
                <img
                  src={`/api/aula/pdf/${lessonId}/${documentId}/${page}`}
                  alt={`${title} · página ${page}`}
                  loading={page <= 2 ? "eager" : "lazy"}
                  draggable={false}
                  className="pointer-events-none block h-full w-full object-contain"
                />
                {/* Capa transparente: "guardar imagen como" apunta a esta capa, no a la página. */}
                <div className="absolute inset-0" aria-hidden />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

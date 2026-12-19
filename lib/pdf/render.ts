import path from "path"

// Render de PDFs del lado del servidor. El archivo original NUNCA sale del
// servidor: el alumno recibe imágenes de cada página con su email como marca
// de agua. Así no hay un PDF que descargar desde la pestaña Red ni desde la consola.
// Módulo sin `server-only` porque también lo usa un hook de Payload.

// pdf.js exige rutas terminadas en "/" (también en Windows).
const pdfjsDir = (folder: string) => path.join(process.cwd(), "node_modules", "pdfjs-dist", folder).replace(/\\/g, "/") + "/"

async function loadPdf(data: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs")
  const task = getDocument({
    // pdf.js transfiere (y vacía) el buffer: se pasa una copia.
    data: new Uint8Array(data),
    standardFontDataUrl: pdfjsDir("standard_fonts"),
    cMapUrl: pdfjsDir("cmaps"),
    cMapPacked: true,
    disableFontFace: true,
    verbosity: 0,
  })
  return { doc: await task.promise, destroy: () => task.destroy() }
}

export async function getPdfPageCount(data: Uint8Array): Promise<number> {
  const { doc, destroy } = await loadPdf(data)
  try {
    return doc.numPages
  } finally {
    await destroy()
  }
}

export type RenderedPage = { image: Buffer; width: number; height: number; pageCount: number }

export async function renderPdfPage(
  data: Uint8Array,
  pageNumber: number,
  { targetWidth, watermark }: { targetWidth: number; watermark: string },
): Promise<RenderedPage> {
  const { createCanvas } = await import("@napi-rs/canvas")
  const { doc, destroy } = await loadPdf(data)
  try {
    if (pageNumber < 1 || pageNumber > doc.numPages) throw new RangeError("Página fuera de rango")
    const page = await doc.getPage(pageNumber)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: Math.min(3, targetWidth / base.width) })
    const width = Math.ceil(viewport.width)
    const height = Math.ceil(viewport.height)

    const canvas = createCanvas(width, height)
    const context = canvas.getContext("2d")
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, width, height)
    // Los tipos de pdf.js esperan un canvas del DOM; el de @napi-rs/canvas es compatible.
    await page.render({ canvas: canvas as never, canvasContext: context as never, viewport }).promise

    drawWatermark(context, width, height, watermark)

    const image = await canvas.encode("webp", 82)
    page.cleanup()
    return { image, width, height, pageCount: doc.numPages }
  } finally {
    await destroy()
  }
}

type Ctx2D = {
  save(): void
  restore(): void
  translate(x: number, y: number): void
  rotate(angle: number): void
  fillText(text: string, x: number, y: number): void
  measureText(text: string): { width: number }
  font: string
  fillStyle: unknown
  textAlign: string
  textBaseline: string
}

/** Marca de agua en diagonal, repetida en toda la página: identifica a quien filtre una captura. */
function drawWatermark(context: Ctx2D, width: number, height: number, text: string) {
  const fontSize = Math.round(width / 38)
  context.save()
  context.font = `600 ${fontSize}px sans-serif`
  context.fillStyle = "rgba(120, 120, 120, 0.16)"
  context.textAlign = "center"
  context.textBaseline = "middle"
  context.translate(width / 2, height / 2)
  context.rotate(-Math.PI / 6)
  const stepX = context.measureText(text).width + fontSize * 4
  const stepY = fontSize * 7
  const span = Math.hypot(width, height)
  for (let y = -span / 2; y <= span / 2; y += stepY) {
    const offset = (Math.round(y / stepY) % 2) * (stepX / 2)
    for (let x = -span / 2; x <= span / 2; x += stepX) {
      context.fillText(text, x + offset, y)
    }
  }
  context.restore()
}

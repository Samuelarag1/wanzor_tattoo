// Genera PDFs de muestra (sin dependencias) para el seed de desarrollo.
// Texto en WinAnsi/latin1 para que se vean los acentos con Helvetica.

type Page = { heading: string; paragraphs: string[] }

const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")

function wrap(text: string, maxChars: number) {
  const lines: string[] = []
  let line = ""
  for (const word of text.split(/\s+/)) {
    if ((line + " " + word).trim().length > maxChars) {
      lines.push(line.trim())
      line = word
    } else {
      line += " " + word
    }
  }
  if (line.trim()) lines.push(line.trim())
  return lines
}

export function buildSamplePdf(title: string, pages: Page[]): Buffer {
  const objects: string[] = []
  const add = (body: string) => objects.push(body)

  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>") // 1
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>") // 2
  const pagesObjectNumber = 3 + pages.length * 2
  const kids: number[] = []

  pages.forEach((page, index) => {
    const ops: string[] = []
    // Franja superior oscura con el nombre de la marca
    ops.push("0.04 0.04 0.04 rg 0 742 612 50 re f")
    ops.push("BT /F2 12 Tf 0.84 0.69 0.30 rg 56 762 Td (WANZOR TATT · ACADEMIA) Tj ET")
    ops.push(`BT /F1 9 Tf 0.7 0.7 0.7 rg 470 762 Td (${escape(`Página ${index + 1} de ${pages.length}`)}) Tj ET`)
    // Título del documento y del capítulo
    ops.push(`BT /F1 11 Tf 0.45 0.45 0.45 rg 56 700 Td (${escape(title.toUpperCase())}) Tj ET`)
    ops.push(`BT /F2 24 Tf 0.08 0.08 0.08 rg 56 668 Td (${escape(page.heading)}) Tj ET`)
    ops.push("0.84 0.69 0.30 rg 56 652 48 3 re f")
    let y = 620
    for (const paragraph of page.paragraphs) {
      for (const line of wrap(paragraph, 88)) {
        ops.push(`BT /F1 11.5 Tf 0.15 0.15 0.15 rg 56 ${y} Td (${escape(line)}) Tj ET`)
        y -= 17
      }
      y -= 12
    }
    ops.push("0.85 0.85 0.85 rg 56 60 500 0.6 re f")
    ops.push("BT /F1 8.5 Tf 0.55 0.55 0.55 rg 56 44 Td (Material de uso personal. Prohibida su reproducción o distribución.) Tj ET")

    const stream = ops.join("\n")
    add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`)
    const contentsNumber = objects.length
    add(
      `<< /Type /Page /Parent ${pagesObjectNumber} 0 R /MediaBox [0 0 612 792] ` +
        `/Resources << /Font << /F1 1 0 R /F2 2 0 R >> >> /Contents ${contentsNumber} 0 R >>`,
    )
    kids.push(objects.length)
  })

  add(`<< /Type /Pages /Kids [${kids.map((kid) => `${kid} 0 R`).join(" ")}] /Count ${kids.length} >>`)
  add(`<< /Type /Catalog /Pages ${pagesObjectNumber} 0 R >>`)
  add(`<< /Title (${escape(title)}) /Producer (Wanzor Academia seed) >>`)
  const catalogNumber = objects.length - 1
  const infoNumber = objects.length

  let output = "%PDF-1.4\n"
  const offsets: number[] = []
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(output, "latin1"))
    output += `${index + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = Buffer.byteLength(output, "latin1")
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  output += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")
  output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogNumber} 0 R /Info ${infoNumber} 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(output, "latin1")
}

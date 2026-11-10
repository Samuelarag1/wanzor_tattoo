/**
 * Simulación automatizada del happy path del alumno + controles de acceso.
 *
 *   npm run dev          # en otra terminal (PAYMENT_PROVIDER=dev, sin RESEND_API_KEY)
 *   npm run test:e2e
 *
 * Requisitos: base con seed (`npm run db:seed`) y Chromium de Playwright
 * (`npx playwright install chromium` la primera vez). Crea un alumno nuevo
 * por corrida; para limpiar: `SEED_RESET=1 npm run db:seed`.
 * Capturas en .dev/e2e/ (ignorado por git). Ver docs/happy-path.md.
 */
import { mkdirSync, readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { chromium } from "playwright"

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000"
const OUTBOX = path.resolve(".dev/outbox")
const SHOTS = path.resolve(".dev/e2e")
const PASSWORD = "MiClave2026!"
mkdirSync(SHOTS, { recursive: true })

const results = []
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail })

function latestEmailTo(to) {
  const files = readdirSync(OUTBOX).filter((file) => file.endsWith(".json"))
  return files
    .map((file) => JSON.parse(readFileSync(path.join(OUTBOX, file), "utf8")))
    .filter((mail) => mail.to === to)
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0]
}

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const api = context.request
const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
const email = `alumno.${Date.now()}@example.com`

try {
  // 1. Sin sesión, el aula redirige al login conservando el destino
  await page.goto(`${BASE}/mi-academia/principiante`)
  check("sin sesión → /login?next=…", page.url().includes("/login?next=%2Fmi-academia%2Fprincipiante"), page.url())

  // 2. Google sin credenciales → aviso en el login
  await page.goto(`${BASE}/api/auth/google`)
  check("Google sin configurar → aviso", page.url().includes("error=google_no_configurado"))
  await shot("01-login")

  // 3. Compra como invitado
  await page.goto(`${BASE}/checkout/principiante`)
  await page.fill('input[name="name"]', "Alumno de Prueba")
  await page.fill('input[name="email"]', email)
  await shot("02-checkout")
  await Promise.all([page.waitForURL(/\/checkout\/simulador\//), page.click('button[type="submit"]')])
  check("checkout crea la orden y abre el simulador", /\/checkout\/simulador\/[0-9a-f-]{36}$/.test(page.url()))
  await shot("03-simulador")

  // 4. Pago aprobado → cumplimiento (cuenta + inscripción + email)
  await Promise.all([page.waitForURL(/\/checkout\/resultado/), page.click("text=Aprobar pago")])
  check("resultado: pago aprobado", (await page.textContent("main")).includes("¡Pago aprobado!"))
  await shot("04-resultado")
  const mail = latestEmailTo(email)
  const activationLink = mail?.html.match(/href="([^"]*activar-cuenta\?token=[^"]+)"/)?.[1]?.replace(/&amp;/g, "&")
  check("email de acceso con link de activación", Boolean(activationLink), mail?.subject)

  // 5. Activación de la cuenta
  await page.goto(activationLink)
  await page.fill('input[name="password"]', PASSWORD)
  await page.fill('input[name="confirm"]', PASSWORD)
  await Promise.all([page.waitForURL(/\/mi-academia\?bienvenida=1/), page.click('button[type="submit"]')])
  check("activar cuenta abre la sesión", true)
  check("panel: 1 de 3 niveles activos", (await page.textContent("main")).includes("1 de 3 niveles activos"))
  await shot("05-panel")

  // 6. Lección de video: el progreso se guarda y se completa sola al 90 %
  await page.goto(`${BASE}/mi-academia/principiante/bioseguridad`)
  let beacons = 0
  page.on("request", (request) => request.url().includes("/api/aula/progreso") && beacons++)
  await page.click('button[aria-label="Reproducir"]')
  await page.click('button[title="Velocidad de simulación"]') // 8x
  await page.click('button[title="Velocidad de simulación"]') // 32x
  await page.waitForFunction(() => document.querySelector("main")?.textContent?.includes("Completada"), null, { timeout: 60_000 })
  check("beacons de progreso enviados", beacons > 3, `${beacons}`)
  check("lección completada automáticamente", true)
  await shot("06-video")

  // 7. Lección PDF: páginas como imagen con marca de agua
  await page.goto(`${BASE}/mi-academia/principiante/checklist-higiene`)
  await page.waitForFunction(
    () => [...document.querySelectorAll("img[alt*='página']")].some((img) => img.complete && img.naturalWidth > 0),
    null,
    { timeout: 30_000 },
  )
  const pages = await page.$$eval("img[alt*='página']", (images) => images.map((image) => image.getAttribute("src")))
  check("visor PDF renderiza las páginas", pages.length > 0, `${pages.length} páginas`)
  await shot("07-pdf")

  // 8. Accesos indebidos con la sesión del alumno
  const lessons = await (await api.get(`${BASE}/api/lessons?limit=1&depth=1`)).json()
  const exposed = ["body", "summary", "video", "documents"].filter((field) => field in (lessons.docs?.[0] ?? {}))
  check("API REST no expone contenido de lecciones", exposed.length === 0, exposed.join(","))
  check("API REST de PDFs → 403", (await api.get(`${BASE}/api/lesson-resources`)).status() === 403)
  check("archivo PDF original → 403", (await api.get(`${BASE}/api/lesson-resources/file/principiante-checklist-higiene.pdf`)).status() === 403)
  check("página PDF abierta como documento → 403", (await api.get(`${BASE}${pages[0]}`, { headers: { "sec-fetch-dest": "document" } })).status() === 403)
  const zero = "00000000-0000-4000-8000-000000000000"
  check("PDF de otra lección → 404", (await api.get(`${BASE}/api/aula/pdf/${zero}/${zero}/1`)).status() === 404)
  check("órdenes → 403", (await api.get(`${BASE}/api/orders`)).status() === 403)
  check("crear inscripción → 403", (await api.post(`${BASE}/api/enrollments`, { data: {} })).status() === 403)
  await page.goto(`${BASE}/mi-academia/intermedio/tecnicas-de-sombreado`)
  check("lección de un curso no comprado → curso bloqueado", page.url().endsWith("/mi-academia/intermedio"))

  // 9. Logout, login fallido y login correcto
  await page.goto(`${BASE}/mi-academia`)
  await Promise.all([page.waitForURL(/\/login\?salida=1/), page.click('button[aria-label="Cerrar sesión"]')])
  check("logout", true)
  check("sin sesión, página PDF → 401", (await api.get(`${BASE}${pages[0]}`)).status() === 401)
  await page.fill('input[name="email"]', email)
  await page.fill('input[name="password"]', "incorrecta")
  await page.click('button[type="submit"]')
  await page.waitForSelector("form p[role=alert]")
  check("contraseña incorrecta → error (sin borrar el email)", (await page.inputValue('input[name="email"]')) === email)
  await page.fill('input[name="password"]', PASSWORD)
  await Promise.all([page.waitForURL(/\/mi-academia$/), page.click('button[type="submit"]')])
  check("login con contraseña", true)
  check("el progreso persiste", /01\s*Lecciones completadas/.test(await page.textContent("main")))

  // 10. Segunda compra con sesión: se suma a la misma cuenta
  await page.goto(`${BASE}/checkout/intermedio`)
  check("checkout con sesión bloquea el email", await page.$eval('input[name="email"]', (input) => input.readOnly))
  await Promise.all([page.waitForURL(/\/checkout\/simulador\//), page.click('button[type="submit"]')])
  await Promise.all([page.waitForURL(/\/checkout\/resultado/), page.click("text=Aprobar pago")])
  await page.goto(`${BASE}/mi-academia`)
  check("segunda compra suma el nivel", (await page.textContent("main")).includes("2 de 3 niveles activos"))
} catch (error) {
  check("ejecución sin errores", false, error.message.split("\n")[0])
} finally {
  await browser.close()
}

for (const { name, ok, detail } of results) console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`)
const passed = results.filter((result) => result.ok).length
console.log(`\n${passed}/${results.length} OK · capturas en ${SHOTS}`)
process.exit(passed === results.length ? 0 : 1)

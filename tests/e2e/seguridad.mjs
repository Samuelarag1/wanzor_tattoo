/**
 * Accesos indebidos por la API REST y redirecciones abiertas.
 *
 *   npm run dev              # en otra terminal, base local con seed
 *   npm run test:seguridad
 */
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000"

let failures = 0
const check = (name, ok, detail = "") => {
  if (!ok) failures++
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  → ${detail}`}`)
}

async function call(method, path, body, token) {
  const response = await fetch(BASE + path, {
    method,
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
    headers: { "content-type": "application/json", ...(token ? { cookie: `payload-token=${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {}
  return { status: response.status, headers: response.headers, text, json }
}
const login = async (collection, email, password) => {
  const { json } = await call("POST", `/api/${collection}/login`, { email, password })
  if (!json?.token) throw new Error(`No se pudo ingresar como ${email}: ¿corriste el seed?`)
  return { token: json.token, id: json.user.id }
}

const student = await login("students", "lucia@ejemplo.com", "demo1234")
const admin = await login("users", "admin@wanzor.local", "wanzor-admin-dev")
const editorEmail = `editor.${Date.now()}@wanzor.local`
await call("POST", "/api/users", { name: "Editor", email: editorEmail, password: "editor-dev-123", role: "editor" }, admin.token)
const editor = await login("users", editorEmail, "editor-dev-123")

// Alumno
const studentUrl = `/api/students/${student.id}`
check("alumno no cambia su email", (await call("PATCH", studentUrl, { email: "victima@ejemplo.com" }, student.token)).status === 403)
check("alumno no cambia su contraseña por la API", (await call("PATCH", studentUrl, { password: "otra-clave-123" }, student.token)).status === 403)
check("no hay registro abierto de alumnos", (await call("POST", "/api/students/first-register", { email: "x@example.com", password: "12345678" })).status === 404)
check("alumno no lee órdenes", (await call("GET", "/api/orders", null, student.token)).status === 403)

// Editor
check("editor no cambia la contraseña de un alumno", (await call("PATCH", studentUrl, { password: "otra-clave-123" }, editor.token)).status === 403)
await call("PATCH", `/api/users/${editor.id}`, { role: "admin" }, editor.token)
check("editor no se hace admin", (await call("GET", `/api/users/${editor.id}`, null, admin.token)).json?.role === "editor")

// Admin: lo que define el servidor no se toca a mano
await call("PATCH", studentUrl, { googleSub: "sub-ajeno" }, admin.token)
check("nadie vincula una cuenta de Google a mano", !(await call("GET", studentUrl, null, admin.token)).json?.googleSub)
const order = (await call("GET", "/api/orders?limit=1&where[status][equals]=paid", null, admin.token)).json?.docs?.[0]
if (order) {
  check("ni un admin altera una orden", (await call("PATCH", `/api/orders/${order.id}`, { amountCents: 1 }, admin.token)).status === 403)
  const page = await call("GET", `/checkout/resultado?orden=${order.id}`)
  check("la página de resultado no expone el email", page.status === 200 && !page.text.includes(order.email) && !page.text.includes(encodeURIComponent(order.email)))
} else console.log("SKIP  órdenes: no hay ninguna pagada (corré antes npm run test:e2e)")
const product = (await call("GET", "/api/products?limit=1", null, admin.token)).json.docs[0]
check("precio con decimales → rechazado", (await call("PATCH", `/api/products/${product.id}`, { priceCents: 10.5 }, admin.token)).status === 400)

// Alta manual: queda a nombre de quien la otorgó, aunque mande otra cosa
const grantee = (await call("POST", "/api/students", { email: `alta.${Date.now()}@example.com`, password: "clave-alta-123", name: "Alta" }, admin.token)).json.doc
const courseId = (await call("GET", "/api/courses?limit=1", null, admin.token)).json.docs[0].id
const grant = await call("POST", "/api/enrollments?depth=0", { student: grantee.id, course: courseId, status: "active", source: "purchase" }, admin.token)
check("alta manual registrada como tal", grant.json?.doc?.source === "admin_grant" && grant.json?.doc?.grantedBy === admin.id, JSON.stringify(grant.json).slice(0, 300))

// Páginas
for (const next of ["/\t/evil.example", "/\n/evil.example", "//evil.example", "/.//evil.example", "/\\evil.example"]) {
  const location = (await call("GET", `/login?next=${encodeURIComponent(next)}`, null, student.token)).headers.get("location") ?? ""
  check(`?next=${JSON.stringify(next)} no sale del sitio`, new URL(location, BASE).pathname === "/mi-academia" && new URL(location, BASE).origin === new URL(BASE).origin, location)
}
const { headers } = await call("GET", "/login")
check("headers de seguridad", headers.get("x-frame-options") === "SAMEORIGIN" && headers.get("x-content-type-options") === "nosniff")

console.log(failures ? `\n${failures} fallas` : "\nTodo OK")
process.exit(failures ? 1 : 0)

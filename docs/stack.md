# Stack y arquitectura

> Estado al 2026-11-10. Describe lo que está **implementado**. Lo que falta está en [mejoras-futuras.md](mejoras-futuras.md).

## 1. Resumen

Una sola aplicación **Next.js** con **Payload CMS** embebido: el mismo proceso sirve el sitio público, el aula privada, el panel de administración (`/admin`) y la API. Payload resuelve la base de datos (PostgreSQL), la autenticación y el admin. La lógica de negocio vive en `features/`, y los servicios externos (Cloudflare Stream, Google, Resend y, más adelante, Mercado Pago) se aíslan en clientes finos en `lib/integrations/`.

No hay backend separado, microservicios, colas ni workers: a esta escala, la robustez la dan la idempotencia, las restricciones únicas de la base y los reintentos de los proveedores.

## 2. Tecnologías

| Capa | Tecnología | Versión | Para qué |
|---|---|---|---|
| Runtime | Node.js | 24 | Servidor y scripts |
| Framework | Next.js (App Router, Turbopack) | 16.3 | Rutas, Server Components, Server Actions, Route Handlers, `proxy.ts` |
| UI | React | 19.2 | Componentes, `useActionState`, `useOptimistic` |
| Lenguaje | TypeScript (`strict`) | 5.7 | Todo el código. El build falla con errores de tipos. |
| Estilos | Tailwind CSS + componentes shadcn/ui (Radix) + lucide-react | 4.2 | Sistema visual existente del sitio |
| Datos, auth y admin | Payload CMS | 3.90 | Colecciones, Local API, control de acceso, sesiones, `/admin` en español |
| Base de datos | PostgreSQL vía `@payloadcms/db-postgres` (Drizzle) | 17 (Docker en desarrollo) | IDs UUID, migraciones versionadas en `migrations/` |
| Validación | zod | 3 | Formularios, cuerpos de requests y variables de entorno |
| Login con Google | OAuth 2.0 / OpenID Connect propio + `jose` | jose 5 | Code + PKCE, verificación del ID token |
| Video | Cloudflare Stream + `@cloudflare/stream-react` | 1.9 | Streaming con URLs firmadas |
| PDF | `pdfjs-dist` + `@napi-rs/canvas` | 6.5 / 1.1 | Render de páginas en el servidor con marca de agua |
| Email | Resend (API HTTP, sin SDK) | — | Emails transaccionales |
| Pagos | Mercado Pago Checkout Pro | — | **Pendiente.** Hoy hay un simulador local. |
| Imágenes | sharp | 0.35 | Procesamiento de uploads de Payload |
| Tests | Playwright | 1.63 | Simulación automatizada del happy path |
| Infra local | Docker Compose | — | Postgres en `localhost:5434` |

## 3. Componentes

```mermaid
flowchart LR
  subgraph clientes["Navegador"]
    pub["Visitante"]
    alu["Alumno"]
    staff["Staff"]
  end

  subgraph app["Aplicación Next.js (un solo despliegue)"]
    direction TB
    web["Sitio público y checkout<br/>app/(frontend)"]
    aula["Aula privada<br/>/mi-academia"]
    api["Route Handlers propios<br/>/api/auth · /api/aula"]
    feat["Lógica de negocio<br/>features/*"]
    subgraph payload["Payload CMS"]
      admin["/admin"]
      local["Local API + control de acceso"]
    end
    integ["Clientes de integración<br/>lib/integrations/*"]
  end

  subgraph ext["Servicios externos"]
    db[("PostgreSQL")]
    cf["Cloudflare Stream"]
    google["Google OAuth"]
    resend["Resend"]
    mp["Mercado Pago<br/>(pendiente)"]
  end

  pub --> web
  alu --> aula
  alu --> api
  staff --> admin
  web --> feat
  aula --> feat
  api --> feat
  feat --> local
  admin --> local
  local --> db
  feat --> integ
  integ --> cf
  integ --> google
  integ --> resend
  integ -.-> mp
```

| Componente | Responsabilidad |
|---|---|
| **Sitio público** | Home, catálogo, detalle de cada nivel y checkout. Las páginas de marketing todavía leen `lib/mock/academia.ts`; el checkout ya lee la base. |
| **Aula** (`/mi-academia`) | Panel del alumno, vista del curso y lección con video o PDF. Siempre dinámica: depende de la sesión. |
| **Route Handlers propios** | Lo que no es un formulario de React: el flujo OAuth de Google, el beacon de progreso y las páginas de PDF como imagen. |
| **`features/*`** | Reglas de negocio por dominio. Reciben el id del usuario como argumento y no leen cookies, así que se pueden probar sin Next. |
| **Payload** | Esquema, migraciones, control de acceso de la API REST y del `/admin`, sesiones y uploads. |
| **`lib/integrations/*`** | Clientes HTTP finos de cada proveedor, sin Payload ni reglas de negocio. Se reemplazan sin tocar el resto. |

## 4. Estructura de carpetas

```text
app/
  (frontend)/                    sitio + aula (layout propio)
    academia/ checkout/ login/ recuperar-contrasena/ activar-cuenta/
    mi-academia/                 privado: [courseSlug]/[lessonSlug]
    api/auth/google/             OAuth: inicio y callback
    api/aula/                    progreso (POST) y páginas de PDF (GET)
    dev/correos/                 bandeja de emails, solo desarrollo
  (payload)/                     generado por Payload: /admin y /api/* (no se edita)
collections/                     esquema Payload · access/ (roles) · hooks/ (normalización)
features/
  auth/                          sesión, login, activación, Google, componentes de formularios
  catalog/                       consultas públicas (productos, precios)
  checkout/                      crear orden, simulador, cumplimiento idempotente
  enrollment/                    ÚNICA regla de acceso al contenido
  learning/                      panel, lección, progreso, video, PDF, componentes del aula
  notifications/                 emails transaccionales (plantillas)
lib/
  env.ts                         variables validadas con zod (server-only)
  payload.ts                     cliente de la Local API
  integrations/                  cloudflare-stream/ · google/ · email/
  pdf/render.ts                  render de páginas con marca de agua
components/                      UI sin acceso a datos (academia/, ui/ de shadcn)
migrations/                      migraciones de Payload, versionadas
scripts/                         seed de desarrollo y PDFs de muestra
tests/e2e/                       simulación automatizada del happy path
proxy.ts                         redirección optimista de /mi-academia (no es seguridad)
payload.config.ts                configuración de Payload
payload-types.ts                 tipos generados (npm run generate:types)
docker-compose.yml               Postgres local
```

**Reglas de dependencia:**

1. `components/` no importa nada de servidor: recibe datos por props.
2. Todo lo que toca Payload, secretos o la base importa `server-only`, así que importarlo desde un Client Component rompe el build. Las excepciones son `payload.config.ts`, `collections/` y los módulos que ellos usan (`lib/integrations/cloudflare-stream`, `lib/pdf`), porque también los carga el CLI de Payload fuera de Next.
3. `features/*` no importa de `app/`. Los dominios se usan entre sí por sus funciones públicas.
4. `lib/integrations/*` no conoce Payload ni reglas de negocio.

## 5. Qué hace cada pieza de Next.js

| Pieza | Se usa para | Ejemplos |
|---|---|---|
| **Server Components** | Leer datos, verificar sesión e inscripción, firmar tokens de video, renderizar | Todas las páginas del aula y del checkout |
| **Client Components** | Estado del navegador y eventos | Reproductor y beacons, visor de PDF, formularios, escudo de contenido |
| **Server Actions** | Mutaciones disparadas por nuestra UI: validar con zod, autorizar, llamar al servicio y redirigir | `loginAction`, `activateAccountAction`, `createCheckoutAction`, `toggleLessonCompletedAction` |
| **Route Handlers** | HTTP que no viene de un formulario: OAuth, `sendBeacon`, imágenes | `/api/auth/google/*`, `/api/aula/progreso`, `/api/aula/pdf/...` |
| **`proxy.ts`** | Redirección rápida a `/login` si no hay cookie. **No es un control de seguridad**: lo es `requireStudent()` en cada página. | `/mi-academia/:path*` |

Las rutas propias bajo `/api` conviven con el catch-all de Payload (`/api/[...slug]`): las específicas tienen prioridad. Está verificado en el build.

## 6. Rutas

| Ruta | Acceso | Render |
|---|---|---|
| `/`, `/academia`, `/academia/[slug]`, `/portafolio`, `/mi-historia`, `/contacto` | Público | Estático |
| `/checkout/[slug]` | Público (usa la sesión si existe) | Dinámico |
| `/checkout/simulador/[orderId]` | Solo con `PAYMENT_PROVIDER=dev` | Dinámico |
| `/checkout/resultado?orden=` | Público (muestra el estado de la orden, con el email enmascarado) | Dinámico |
| `/login`, `/recuperar-contrasena`, `/activar-cuenta` | Público | Dinámico |
| `/mi-academia`, `/mi-academia/[courseSlug]`, `/mi-academia/[courseSlug]/[lessonSlug]` | Alumno con sesión (+ inscripción para el contenido) | Dinámico |
| `/api/auth/google`, `/api/auth/google/callback` | Público | Route Handler |
| `/api/aula/progreso` (POST), `/api/aula/pdf/:lesson/:document/:page` (GET) | Alumno inscripto | Route Handler |
| `/admin` | Staff (`users`) | Payload |
| `/api/*` (REST de Payload) | Según el control de acceso de cada colección | Payload |
| `/dev/correos` | Solo fuera de producción | Dinámico |
| `/gestion` | **Demo con datos ficticios, sin autenticación** | Estático |

## 7. Decisiones principales

| Decisión | Por qué | Alternativas descartadas |
|---|---|---|
| **Monolito Next.js + Payload embebido** | Un deploy, un lenguaje, cero latencia entre front y back. Alcanza de sobra para la escala del negocio. | Backend separado (NestJS/Express): duplica despliegue y auth sin beneficio. |
| **Payload como capa de datos, auth y admin** | Ya estaba integrado y trae un `/admin` completo (formularios, uploads, versiones, roles) que con Prisma + Auth.js habría que construir. | Prisma + Auth.js: dos ORMs sobre las mismas tablas y un admin hecho a mano. |
| **PostgreSQL con IDs UUID** | Relacional, transacciones e índices únicos compuestos. Los UUID no permiten enumerar órdenes ni revelan volúmenes. | IDs enteros: enumerables (`/api/orders/41`, `/42`). |
| **`users` (staff) y `students` (alumnos) separados** | Un error de permisos de alumnos nunca abre el `/admin`. "Inscripto" no es un rol: es tener una inscripción activa. | Una sola colección con roles, o tablas de roles y permisos (sobrearquitectura). |
| **Producto ≠ curso** | Se vende un producto (nivel suelto o bundle) que otorga cursos. Precios y combos cambian sin tocar el contenido. | Precio dentro del curso y el bundle como un "curso especial". |
| **Orden, pago e inscripción separados** | La orden existe antes de pagar. Una orden puede tener varios pagos. El acceso puede venir de una compra o de un alta manual, y perderse por un reembolso. | Una sola tabla `orders` que decide el acceso. |
| **La inscripción es la única fuente del acceso** | Una sola regla (`features/enrollment/access.ts`) la consultan el aula, el progreso, el video y el PDF. | Calcular el acceso desde las órdenes en cada lugar. |
| **Checkout como invitado** | El cliente pidió "pago aprobado → cuenta → email → acceso". Menos fricción antes de pagar. | Registro obligatorio antes de pagar. |
| **Google OAuth propio sobre la sesión de Payload** | Una sola sesión para los dos métodos de login, y control total de la vinculación por email verificado. | Auth.js o Better Auth (segunda capa de sesión) y plugins comunitarios. |
| **Cloudflare Stream con URLs firmadas** | Decisión del negocio. Token firmado localmente, de vida corta, limitado a nuestro dominio, sin descarga. | Mux (más barato a esta escala, era la recomendación anterior) y Bunny Stream. |
| **PDFs renderizados en el servidor** | El PDF nunca viaja al navegador: solo imágenes con la marca de agua del alumno. | pdf.js en el navegador: el archivo completo se puede rescatar de la pestaña Red. |
| **Mercado Pago Checkout Pro** | El vendedor está en Argentina (Stripe no opera con cuentas argentinas). Sin datos de tarjeta en nuestro servidor. | Checkout API o Bricks: más trabajo y más alcance de cumplimiento. |
| **Progreso calculado al leer, completo al 90 %** | Una fila por (alumno, lección). El porcentaje siempre es correcto aunque cambie el temario. | Guardar el porcentaje en la inscripción: se desincroniza. |
| **Borradores y archivado** | El staff edita sin afectar a los alumnos hasta publicar. Lo archivado sale del aula sin perder el progreso. | Borrar contenido; ediciones de curso separadas (por ahora innecesarias). |
| **`levels` → `courses`** | "Nivel" es el nombre comercial. Un curso futuro puede no ser un nivel. Se renombró antes de la primera migración. | Mantener `levels`. |
| **Sustitutos de desarrollo** | Probar el happy path sin cuentas externas, ejercitando el mismo código de negocio. Están bloqueados en producción. | Esperar a tener todas las cuentas para poder probar. |
| **Sin colas ni workers** | Los procesos asíncronos son pocos y cortos. La robustez sale de la idempotencia y los reintentos. | Redis, SQS o workers dedicados. |

## 8. Variables de entorno

La plantilla completa, con instrucciones, está en [`.env.example`](../.env.example). Las valida `lib/env.ts` en el primer uso.

| Variable | Obligatoria | Sin valor |
|---|---|---|
| `DATABASE_URI`, `PAYLOAD_SECRET` (≥ 32 caracteres) | Siempre | No arranca |
| `NEXT_PUBLIC_SITE_URL` | Siempre | `http://localhost:3000` |
| `PAYMENT_PROVIDER` | — | `dev` (simulador). **En producción `dev` no arranca.** |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Para login con Google | Botón deshabilitado |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN`, `CLOUDFLARE_STREAM_CUSTOMER_CODE`, `CLOUDFLARE_STREAM_SIGNING_KEY_ID`, `CLOUDFLARE_STREAM_SIGNING_KEY_JWK` | Para video real | Reproductor de desarrollo (fuera de producción) |
| `RESEND_API_KEY`, `EMAIL_FROM` | **En producción** | Bandeja local `/dev/correos` |

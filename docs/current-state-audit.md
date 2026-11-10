# Auditoría del estado actual (Fase 1)

> **Fecha:** 2026-11-09 · **Rama:** `dev` · **Último commit:** `2c6ea79` ("academy from the scratch")
> **Alcance:** todo el repositorio `wanzor_tattoo`, inspeccionado archivo por archivo. Las versiones salen de `node_modules`, no solo de `package.json`.

## Resumen

El repositorio empezó como un sitio de marketing generado con v0 para vender **mentorías 1 a 1**. Entre septiembre y octubre de 2026 pivoteó a una **Academia digital**: tres niveles (Principiante, Intermedio, Profesional) y un bundle, la "Academia Completa".

Hoy conviven tres capas con distinto grado de madurez:

| Capa | Madurez | Comentario |
|---|---|---|
| Sitio público (marketing) | **Alta** | Home, catálogo, detalle de nivel, portafolio, historia, contacto. SEO base resuelto. |
| Demo navegable de la plataforma | **Alta como UI, nula como backend** | Checkout, aula del alumno, reproductor y panel de gestión funcionan con datos mock (`lib/mock/academia.ts`) y llevan la marca "Vista demo". |
| Backend (Payload CMS 3) | **Esqueleto** | Configuración y 8 colecciones con control de acceso escritas, pero **nunca se ejecutaron contra una base de datos**: no hay Postgres, ni migraciones, ni `payload-types.ts` generado. |

**Conclusión:** el frontend va adelantado y el backend está por conectar. Casi todo el trabajo que falta es de integración: cambiar la fuente de datos mock por una real, sumar la auth real, los pagos y el video. La UI no hace falta rediseñarla. La base técnica que ya existe (Next.js 16 + Payload 3 + Postgres) es adecuada, y [architecture-decisions.md](architecture-decisions.md) explica por qué conviene conservarla en vez de cambiarla por Prisma + Auth.js.

---

## 1. Stack instalado

| Paquete | Versión real | Uso actual |
|---|---|---|
| `next` | 16.3.6 | App Router, Turbopack. Sin `proxy.ts` (ex `middleware.ts`). |
| `react` / `react-dom` | 19.2.4 | Server Components por defecto. |
| `typescript` | 5.7.3 | `strict: true`. **Pero** `next.config.mjs` tiene `typescript.ignoreBuildErrors: true`. |
| `payload` + `@payloadcms/next` + `@payloadcms/db-postgres` + `@payloadcms/richtext-lexical` | 3.90.2 | Montado en `app/(payload)`. Sin DB conectada. |
| `tailwindcss` + `@tailwindcss/postcss` | 4.3.3 | Configuración CSS-first en `app/globals.css` (sin `tailwind.config`). |
| shadcn/ui (Radix) | estilo `new-york` | 57 componentes en `components/ui`; **solo `accordion` se usa**. |
| `zod`, `react-hook-form`, `@hookform/resolvers` | 3.25 / 7.x | Instalados, **sin uso** todavía. |
| `@vercel/analytics` | 1.6.1 | Activo en el layout. |
| `sharp` | 0.35 | Lo usa Payload para procesar imágenes. |
| `graphql` | 16 | Peer dependency de Payload (no hay ruta GraphQL montada). |

**No instalado:** Prisma, Auth.js, SDK de Mercado Pago, SDK de video (Mux, Cloudflare o Bunny), Resend, adaptador de storage de Payload, ESLint (el script `npm run lint` existe pero no hay paquete ni configuración, así que **falla**), ni test runner.

## 2. Estructura de carpetas

```text
wanzor_tattoo/
├─ app/
│  ├─ (frontend)/          # root layout propio (html/body, Oswald, Analytics)
│  │  ├─ page.tsx          # Home de la Academia
│  │  ├─ academia/         # catálogo + [slug] (detalle de producto)
│  │  ├─ checkout/[slug]/  # demo de checkout + /aprobado
│  │  ├─ login/  recuperar-contrasena/
│  │  ├─ mi-academia/      # aula del alumno: [levelSlug]/[lessonSlug]
│  │  ├─ gestion/          # panel admin DEMO (client component, estado local)
│  │  └─ portafolio/  mi-historia/  contacto/
│  ├─ (payload)/           # generado por Payload: /admin y /api/[...slug]
│  ├─ globals.css  robots.ts  sitemap.ts
├─ collections/            # 8 colecciones Payload + access/enrolledLevelAccess.ts
├─ components/
│  ├─ academia/            # 16 componentes de la Academia (marketing + aula)
│  ├─ ui/                  # shadcn (57 archivos)
│  └─ *.tsx                # 18 secciones del sitio original (7 sin uso)
├─ hooks/                  # use-scroll-reveal (usado), use-mobile, use-toast
├─ lib/                    # site.ts (config SEO), utils.ts (cn), mock/academia.ts
├─ styles/                 # globals.css y site.ts — SIN USO (restos de v0)
├─ public/                 # imágenes, fuente Akkurat
├─ payload.config.ts
└─ PENDIENTES-ACADEMIA.md  # checklist de decisiones del cliente
```

No hay `src/`. El alias `@/*` apunta a la raíz, y `@payload-config` a `payload.config.ts`.

## 3. Rutas existentes

| Ruta | Tipo | Render | Fuente de datos | Estado |
|---|---|---|---|---|
| `/` | Pública | Estático | mock + componentes | Implementado |
| `/academia` | Pública | Estático | mock | Implementado (UI) |
| `/academia/[slug]` | Pública | SSG (`generateStaticParams`, 4 productos) | mock | Implementado (UI) |
| `/portafolio`, `/mi-historia`, `/contacto` | Pública | Estático | estático | Implementado |
| `/checkout/[slug]` | Pública | SSG | mock | **Demo**: el `<form>` hace `GET` a `/aprobado` con email y nombre en la query string |
| `/checkout/[slug]/aprobado` | Pública | Dinámico | mock + query string | Demo |
| `/login`, `/recuperar-contrasena` | Pública | Estático / client | ninguna | Demo: cualquier credencial entra |
| `/mi-academia` | **Privada** | Estático | mock (alumna "Lucía Paz") | Demo **sin control de sesión** |
| `/mi-academia/[levelSlug]` | **Privada** | SSG | mock | Demo, sin sesión |
| `/mi-academia/[levelSlug]/[lessonSlug]` | **Privada** | SSG para niveles "comprados" | mock | Demo, sin sesión; reproductor simulado |
| `/gestion` | **Staff** | Client Component completo | arrays dentro del archivo | Demo **pública**, sin auth |
| `/admin/*` | Staff | Payload | Postgres | Montado; **no funciona sin DB** |
| `/api/*` | API | Payload REST | Postgres | Montado; no funciona sin DB |
| `/sitemap.xml`, `/robots.txt` | SEO | Estático | `siteConfig` + mock | `robots` permite indexar todo, incluidas las rutas privadas |

Las páginas privadas declaran `robots: noindex` en su metadata, y eso está bien. Pero `robots.ts` no excluye `/mi-academia`, `/gestion`, `/admin`, `/checkout` ni `/api`.

## 4. Modelo de datos actual (colecciones Payload)

| Colección | Rol | Access control | Observaciones |
|---|---|---|---|
| `users` | Staff (admin de Payload) | Por defecto de Payload | Sin campo de rol. Es la colección con la que se entra al `/admin`. |
| `students` | Alumnos (auth) | Cada alumno lee y edita solo su documento; el staff, todos | Pensada para crearse desde el webhook de pago. |
| `levels` | Copy de venta de cada nivel | Lectura pública | Campos en español (`resultado`, `paraQuien`…). Equivale a "Curso". |
| `modules` | Agrupa lecciones | `enrolledLevelAccess` | FK a `levels`. |
| `lessons` | Contenido | `enrolledLevelAccess` | `level` se copia del módulo con un hook (buena decisión). Video como texto `bunnyVideoId`. Adjuntos → `media`. |
| `media` | Imágenes **y PDFs** | **Lectura pública** | Problema: los PDFs de las lecciones quedarían públicos. |
| `products` | SKU vendible (nivel o bundle) | Lectura pública | Bien desacoplado del contenido. Precio como `number` (decimal). |
| `orders` | Compras | Solo staff | `mpPaymentId` **requerido y único**: mezcla la orden con el pago (ver §11). |

`collections/access/enrolledLevelAccess.ts` calcula los niveles habilitados a partir de las `orders` aprobadas del alumno. El propio archivo aclara que la lógica nunca se probó contra datos reales.

## 5. Autenticación y autorización

- **Definida pero no conectada.** Payload tiene auth en `users` y `students` (JWT en cookie HTTP-only), pero ninguna ruta del frontend consulta la sesión.
- No existe `proxy.ts` (antes `middleware.ts`), ni helpers de sesión, ni guards en layouts.
- `LoginForm` simula el login: hace `router.push("/mi-academia")` con cualquier dato. `recuperar-contrasena` también es simulado.
- No hay roles de staff.

## 6. Acceso a datos

- El 100 % de las pantallas lee de `lib/mock/academia.ts`. Esos tipos espejan las colecciones de Payload a propósito, y su comentario lo explica: así el reemplazo cambia la fuente de datos, no la UI. Es un buen punto de partida.
- `/gestion` tiene sus propios arrays de ejemplo (`sampleStudents`, `sampleOrders`) dentro del archivo de página.
- No se usa la Local API de Payload en ningún lado y no hay capa de acceso a datos.

## 7. Estilos y sistema de diseño

- **Tokens** en `app/globals.css` (Tailwind v4, `@theme inline`): tema oscuro único, colores oklch, acento dorado `oklch(0.75 0.08 85)`, `--radius` 0.5rem (la UI de la Academia usa esquinas rectas).
- **Tipografía:** Oswald (`next/font`, títulos en mayúsculas con tracking amplio) y Akkurat (local), más un stack sans.
- **Componentes:** la UI de la Academia está hecha a mano con utilidades de Tailwind y responde a una línea visual "premium" muy marcada. shadcn está instalado, pero salvo `accordion` no se usa.
- **Sin uso:** `styles/globals.css` (tema shadcn por defecto) y `styles/site.ts`. También hay duplicados: `hooks/use-mobile.ts` y `components/ui/use-mobile.tsx`, `hooks/use-toast.ts` y `components/ui/use-toast.ts`, y conviven `toast` y `sonner`.
- **Animaciones:** `hooks/use-scroll-reveal.ts` (IntersectionObserver), muy usado.

## 8. Variables de entorno (`.env.example`)

| Variable | Fase | Pública | Estado |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_INSTAGRAM_URL`, `NEXT_PUBLIC_WHATSAPP_URL`, `NEXT_PUBLIC_BOOKING_URL`, `NEXT_PUBLIC_CONTACT_EMAIL` | Sitio | Sí | En uso vía `lib/site.ts` (con defaults) |
| `GOOGLE_SITE_VERIFICATION`, `FACEBOOK_DOMAIN_VERIFICATION` | SEO | No | En uso |
| `DATABASE_URI`, `PAYLOAD_SECRET` | 0 | No | Vacías. `payload.config.ts` usa `""` como fallback, así que no falla rápido. |
| `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY` | 3 | No | Sin uso |
| `RESEND_API_KEY` | 3 | No | Sin uso |
| `BLOB_READ_WRITE_TOKEN` | 3/4 | No | Sin uso |
| `BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_API_KEY` | 4 | No | Sin uso |

Observaciones:

- No hay validación de variables: si falta un secreto, el error aparece tarde y es confuso.
- `.gitignore` ignora `.env*.local` pero **no `.env`**. Payload y la mayoría de las guías usan `.env`, así que un secreto podría terminar en git.
- El default de `NEXT_PUBLIC_CONTACT_EMAIL` es `Asesorías.wanzortatt@gmail.com`. Con la tilde, **no es una dirección de Gmail válida**: probablemente es un reemplazo de texto accidental y hay que confirmarlo con el cliente.
- `.env.example` y `PENDIENTES-ACADEMIA.md` mencionan un plan técnico en `C:\Users\Samuel\.claude\plans\…` que **ya no existe**. Esta carpeta `docs/` lo reemplaza.

## 9. Integraciones externas

| Integración | Estado |
|---|---|
| Vercel Analytics | Activa |
| WhatsApp / Instagram (links) | Activos |
| Verificación Google / Meta | Activa (si hay variables) |
| PostgreSQL | Pendiente: no hay instancia |
| Mercado Pago | Pendiente |
| Video (Bunny planificado) | Pendiente: solo existe el campo `bunnyVideoId` |
| Email (Resend planificado) | Pendiente |
| Storage de archivos (Vercel Blob planificado) | Pendiente: hoy Payload guardaría en disco local, lo que en Vercel no persiste |

## 10. Convenciones observadas (a respetar)

- Archivos en **kebab-case** y componentes con **named exports** en PascalCase (salvo las páginas).
- **Rutas y copy en español** (`/mi-academia`, `/gestion`, `/recuperar-contrasena`). Identificadores de código mayormente en inglés, con excepción de algunos campos de Payload (`resultado`, `paraQuien`, `queIncluye`, `comoFunciona`).
- Comentarios en español que explican el **porqué**, no el qué.
- Server Components por defecto, con `"use client"` en las hojas interactivas. La excepción es `/gestion`, que es client entera.
- Las pantallas simuladas llevan `DemoBadge`, y las privadas, `robots: noindex`.
- Los datos mock replican la forma de las colecciones reales.
- Documentación del proyecto en Markdown en español (`PENDIENTES-ACADEMIA.md`).

---

## 11. Diagnóstico

### Implementado
- Sitio público completo con identidad visual definida (Home, catálogo, detalle, portafolio, historia, contacto).
- SEO base: metadata por página, Open Graph, `sitemap.ts`, `robots.ts` y datos estructurados.
- UI completa del flujo de compra y del aula (checkout, pago aprobado, login, recuperación, mis cursos, curso, lección con reproductor y PDF, panel de gestión), como demo.
- Integración estructural de Payload 3 en el mismo proyecto Next.js (rutas `/admin` y `/api` generadas).

### Parcialmente implementado
- **Modelo de datos:** colecciones definidas, nunca migradas ni probadas.
- **Control de acceso:** `enrolledLevelAccess` escrito pero sin probar, y se basa en `orders` (ver refactor).
- **Autenticación:** colecciones auth definidas; la UI de login y recuperación no está conectada.
- **Administración:** `/admin` de Payload montado sin DB, y `/gestion` con estado local que no persiste.
- **Reproductor:** UI con controles reales sobre una imagen fija.
- **Checkout:** UI sin integración.

### Pendiente
- Base de datos, migraciones y datos semilla.
- Integración con Mercado Pago (preferencias, webhooks, conciliación).
- Proveedor de video y protección de reproducción.
- Emails transaccionales.
- Storage persistente de archivos (imágenes públicas y PDFs privados).
- Progreso real del alumno, y certificados (si el negocio los define).
- Validación de entorno, tests, CI, monitoreo de errores.
- Páginas legales (términos, privacidad, reembolsos).

### Necesita refactorización
Ninguno de estos cambios afecta datos reales, porque todavía no existe base de datos. Por eso **conviene hacerlos antes de la primera migración**.

| # | Qué | Por qué | Prioridad |
|---|---|---|---|
| R1 | `orders.mpPaymentId` requerido y único | La orden tiene que existir **antes** del pago (es el `external_reference` en Mercado Pago), y una orden puede tener varios intentos de pago. Separar `orders` y `payments`. | Alta |
| R2 | El acceso se deriva de `orders` aprobadas | No contempla altas manuales, revocaciones por reembolso, vencimientos ni contenido gratuito. Introducir `enrollments` como fuente de verdad del acceso. | Alta |
| R3 | `media` con lectura pública admite PDFs | Los PDFs de las lecciones serían públicos. Separar `media` (imágenes públicas) de `lesson-resources` (archivos protegidos). | Alta |
| R4 | `lessons.bunnyVideoId` (texto) | Ata el modelo a un proveedor y no representa el ciclo de vida del video (subiendo, procesando, listo). Pasar a la entidad `video-assets`. | Alta |
| R5 | `next.config.mjs` → `ignoreBuildErrors: true` | Con lógica de pagos y permisos, un error de tipos no puede llegar a producción. Hay que sacarlo. | Alta |
| R6 | Páginas privadas con `generateStaticParams` | El contenido protegido tiene que renderizarse por request, después de verificar la sesión. Nunca prerenderizado. | Alta (al conectar datos) |
| R7 | `/gestion` pública | Antes de producción tiene que exigir sesión de staff, o eliminarse. | Alta (al conectar datos) |
| R8 | `levels` → `courses` y campos en español | Generaliza para cursos fuera de la escalera de niveles y unifica la convención de identificadores en inglés (el copy sigue en español). | Media |
| R9 | `users` sin rol | Hace falta distinguir admin de editor (por ejemplo, que un editor no vea pagos). | Media |
| R10 | Checkout con `GET` y PII en la URL | Email y nombre quedan en logs e historial. El flujo real tiene que ser un `POST` (Server Action). | Media (al implementar pagos) |
| R11 | `robots.ts` sin exclusiones | Excluir `/mi-academia`, `/gestion`, `/admin`, `/checkout` y `/api`. | Baja |
| R12 | `.gitignore` sin `.env` | Riesgo de commitear secretos. | Alta (antes de crear la DB) |
| R13 | Código sin uso | `styles/`, 7 secciones legacy, ~56 componentes shadcn sin uso, hooks duplicados, `tsconfig.tsbuildinfo` versionado. Limpiar de a poco, sin bloquear nada. | Baja |
| R14 | Copy de mentoría en `lib/site.ts` y `structured-data.tsx` | Ya figura en `PENDIENTES-ACADEMIA.md` §6. | Media (negocio) |
| R15 | Script `lint` roto | Falta ESLint y su configuración. | Media |

## 12. Lo que conviene conservar tal como está

- La **separación Product ↔ Level (Course)**: el bundle es un producto que otorga varios cursos. Es el diseño correcto.
- El **hook que copia el curso en cada lección** (`lessons.level`): permite filtrar el acceso por un solo campo indexado.
- La separación **staff (`users`) / alumnos (`students`)** en colecciones distintas: un alumno nunca puede entrar al `/admin`.
- La **forma de los datos mock**, que hace barato el reemplazo.
- Toda la **UI** de la Academia: cumple el estándar visual pedido por el cliente.

# Organización del proyecto Next.js

> **Estado:** **[Recomendado]**. Respeta lo que ya existe (sin `src/`, alias `@/` en la raíz, rutas en español, kebab-case) y solo agrega lo que falta para separar responsabilidades. Evita las capas que este proyecto no necesita.

## 1. Estructura propuesta

```text
wanzor_tattoo/
├─ app/
│  ├─ (frontend)/                      # sitio + aula · root layout propio
│  │  ├─ layout.tsx
│  │  ├─ page.tsx                      # Home
│  │  ├─ academia/                     # catálogo y detalle · públicos, estáticos, revalidados al publicar
│  │  │  └─ [slug]/page.tsx
│  │  ├─ portafolio/ mi-historia/ contacto/
│  │  ├─ (auth)/                       # grupo sin efecto en la URL
│  │  │  ├─ login/
│  │  │  ├─ recuperar-contrasena/
│  │  │  └─ activar-cuenta/            # define la contraseña con un token (nuevo)
│  │  ├─ checkout/
│  │  │  ├─ [slug]/page.tsx            # formulario → Server Action createCheckout
│  │  │  └─ resultado/page.tsx         # lee el estado de la orden en la DB (reemplaza /aprobado)
│  │  ├─ mi-academia/                  # PRIVADO
│  │  │  ├─ layout.tsx                 # requireStudent() · todo lo de abajo es dinámico
│  │  │  ├─ page.tsx
│  │  │  ├─ perfil/
│  │  │  └─ [courseSlug]/
│  │  │     ├─ page.tsx
│  │  │     └─ [lessonSlug]/page.tsx   # canAccessCourse() + firma de tokens de video
│  │  ├─ gestion/                      # STAFF · métricas
│  │  │  └─ layout.tsx                 # requireStaff('admin')
│  │  └─ api/                          # Route Handlers propios (terceros y beacons)
│  │     ├─ webhooks/mercadopago/route.ts
│  │     ├─ webhooks/mux/route.ts
│  │     └─ progress/route.ts
│  ├─ (payload)/                       # GENERADO por Payload: /admin y /api/* · no se edita
│  ├─ globals.css  robots.ts  sitemap.ts
│
├─ collections/                        # PERSISTENCIA: esquema Payload
│  ├─ Users.ts  Students.ts  Courses.ts  Modules.ts  Lessons.ts
│  ├─ VideoAssets.ts  LessonResources.ts  Media.ts
│  ├─ Products.ts  Orders.ts  Payments.ts  Enrollments.ts
│  ├─ LessonProgress.ts  WebhookEvents.ts
│  ├─ access/                          # isStaff, isAdmin, enrolledCourseAccess, ownDocument
│  └─ hooks/                           # copyCourseFromModule, normalizeEmail, revalidateCatalog
│
├─ features/                           # NEGOCIO, organizado por dominio
│  ├─ auth/
│  │  ├─ session.ts                    # getStudent, requireStudent, requireStaff
│  │  ├─ actions.ts                    # login, logout, activateAccount, requestPasswordReset
│  │  └─ schemas.ts                    # zod
│  ├─ catalog/
│  │  ├─ queries.ts                    # getPublishedCourses, getProductBySlug, getPublicCurriculum
│  │  └─ dto.ts
│  ├─ enrollment/
│  │  ├─ access.ts                     # canAccessCourse, getActiveCourseIds
│  │  └─ grant.ts                      # grantEnrollment, revokeEnrollment
│  ├─ checkout/
│  │  ├─ actions.ts                    # createCheckout
│  │  ├─ fulfillment.ts                # fulfillOrder · idempotente
│  │  └─ schemas.ts
│  ├─ learning/
│  │  ├─ queries.ts                    # getLessonForPlayer, getCourseOutline, getCourseProgress
│  │  ├─ progress.ts                   # recordProgress + regla de completitud
│  │  ├─ actions.ts                    # markLessonComplete
│  │  └─ components/                   # lesson-player.tsx ("use client"), course-outline
│  └─ admin-metrics/
│     └─ queries.ts                    # KPIs para /gestion
│
├─ lib/
│  ├─ payload.ts                       # getPayloadClient() memorizado
│  ├─ env.ts                           # variables validadas con zod · server-only
│  ├─ integrations/                    # SERVICIOS EXTERNOS · clientes finos, sin lógica de negocio
│  │  ├─ mercadopago/  client.ts  signature.ts  mappers.ts
│  │  ├─ mux/          client.ts  tokens.ts  webhooks.ts
│  │  └─ email/        send.ts  templates/
│  ├─ site.ts                          # config del sitio (ya existe)
│  └─ utils.ts                         # cn() y utilidades puras (ya existe)
│
├─ components/
│  ├─ ui/                              # primitivas shadcn
│  ├─ layout/                          # navbar, footer, student-header, whatsapp-button
│  └─ academia/                        # piezas visuales de marketing y aula · sin acceso a datos
├─ hooks/                              # hooks de cliente genéricos (use-scroll-reveal)
├─ migrations/                         # migraciones de Payload, versionadas
├─ scripts/seed.ts                     # carga inicial a partir de lib/mock/academia.ts
├─ tests/                              # unit (vitest) y e2e (playwright)
├─ docs/
├─ proxy.ts                            # Next 16: redirección optimista (ex middleware.ts)
├─ payload.config.ts
└─ payload-types.ts                    # GENERADO por Payload, versionado
```

**Dónde queda cada responsabilidad del pedido:**

| Pedido | Ubicación |
|---|---|
| App y routing | `app/` |
| Componentes visuales | `components/` (genéricos) y `features/*/components` (de un dominio) |
| Features o módulos de negocio | `features/*` |
| Acceso a datos | `collections/` (esquema) + `lib/payload.ts` + `features/*/queries.ts` |
| Servicios externos | `lib/integrations/*` |
| Validaciones | `features/*/schemas.ts` (zod) + validaciones de campo en `collections/` |
| Tipos | `payload-types.ts` (entidades) + `features/*/dto.ts` (lo que llega a la UI) |
| Autenticación y autorización | `features/auth`, `features/enrollment/access.ts`, `collections/access/` y `proxy.ts` (solo UX) |
| Acciones de servidor | `features/*/actions.ts` |
| Utilidades compartidas | `lib/utils.ts`, `hooks/` |

> El nombre es `features/` y no `modules/` para no confundirlo con los módulos de un curso.

## 2. Reglas de dependencia

```mermaid
flowchart TD
  app["app/<br/>páginas, layouts, route handlers"]
  feat["features/*<br/>reglas, queries, actions, DTOs"]
  comp["components/*<br/>UI pura"]
  ui["components/ui<br/>shadcn"]
  pay["lib/payload.ts"]
  col["collections/<br/>esquema, access, hooks"]
  integ["lib/integrations/*<br/>Mercado Pago, Mux, email"]
  env["lib/env.ts"]

  app --> feat
  app --> comp
  feat --> comp
  feat --> pay
  feat --> integ
  comp --> ui
  pay --> col
  integ --> env
  pay --> env
```

1. **`components/` no importa nada de servidor:** ni `features/*/queries`, ni `lib/payload`, ni integraciones. Recibe datos por props.
2. **Los módulos con secretos o con Payload importan `server-only`**, así que importarlos desde un Client Component rompe el build.
3. **`features/*` no importa de `app/`.** Los dominios se comunican por sus funciones públicas (por ejemplo, `checkout/fulfillment` usa `enrollment/grant`).
4. **`lib/integrations/*` no conoce Payload ni reglas de negocio:** recibe y devuelve datos planos. Así se prueba y se reemplaza por separado.
5. **`collections/` no importa de `features/`.** Las funciones de acceso de Payload pueden reutilizar helpers puros de `collections/access`.

## 3. Qué hace cada pieza de Next.js

### Server Components (por defecto)
- **Hacen:** leer datos con funciones de `features/*/queries`, verificar sesión y permisos (`requireStudent`, `canAccessCourse`), firmar tokens de video, renderizar.
- **No hacen:** mutar datos ni pasar documentos completos de Payload a un Client Component. **Todo lo que se pasa como prop a un Client Component termina en el HTML de la página**, así que se pasan DTOs mínimos.
- **En el proyecto:** todas las páginas, el layout de `/mi-academia` y la lección.

### Client Components (`"use client"`)
- **Hacen:** estado y eventos del navegador. El reproductor y el envío de progreso, formularios con `react-hook-form` + zod (feedback inmediato), toggles, animaciones (`use-scroll-reveal`).
- **No hacen:** decidir permisos ni importar Payload, integraciones o `lib/env`.
- **En el proyecto:** `lesson-player`, `login-form`, el botón de completar, el navbar y las secciones animadas.

### Server Actions (`"use server"` en `features/*/actions.ts`)
- **Hacen:** las mutaciones que dispara **nuestra** UI. Cada action sigue siempre el mismo orden: (1) validar el input con zod, (2) verificar sesión y permisos, (3) llamar al servicio, (4) `revalidatePath` o `redirect`, y (5) devolver un resultado tipado (`{ ok: true } | { ok: false, error }`).
- **No hacen:** confiar en IDs, precios o roles que mande el cliente, ni atender llamadas de terceros.
- **En el proyecto:** `login`, `logout`, `activateAccount`, `requestPasswordReset`, `createCheckout`, `markLessonComplete`, `grantEnrollment` (admin), `resendAccessEmail` (admin).

### Route Handlers (`app/(frontend)/api/**/route.ts`)
- **Hacen:** recibir HTTP de quien no es un formulario de React. Webhooks (necesitan el cuerpo crudo para verificar firmas y una URL estable), el beacon de progreso (`navigator.sendBeacon` necesita una URL) y, más adelante, crons.
- **No hacen:** lógica de negocio. Validan, autentican (firma o cookie) y delegan a `features/*`.
- **Convivencia con Payload:** el catch-all `/api/[...slug]` de Payload y estas rutas comparten el prefijo `/api`. Las rutas específicas tienen prioridad sobre el catch-all, pero hay que **verificarlo en la Etapa 1**, y ninguna colección puede llamarse `webhooks` ni `progress`. La alternativa son los *custom endpoints* de Payload.

### Capa de servicios (`features/*`)
- **Hace:** las reglas de negocio y la orquestación (Payload + integraciones). Recibe al usuario y los datos como argumentos (no lee cookies), así que se puede probar con Vitest sin levantar Next.
- **Ejemplos:** `fulfillOrder(paymentFromProvider)`, `recordProgress(student, lessonId, position)`, `canAccessCourse(student, courseId)`, `getPublicCurriculum(courseSlug)`.

### Capa de persistencia (`collections/` + Local API)
- **Hace:** esquema, migraciones, validaciones de campo, índices y únicos, control de acceso (protege la API REST y el `/admin`), hooks de integridad (copiar el curso, normalizar emails, revalidar caché) y transacciones.
- **Regla crítica:** la Local API **ignora el control de acceso por defecto** (`overrideAccess: true`). Las consultas hechas en nombre de un alumno se filtran explícitamente en el servicio (por ejemplo, por `canAccessCourse`) o se ejecutan con `user` y `overrideAccess: false`. Ver [security.md §4](security.md#4-riesgos-propios-de-payload).
- **Para agregados complejos** (métricas de `/gestion`), SQL directo con el cliente Drizzle que expone el adaptador (`payload.db.drizzle`), encapsulado en `features/admin-metrics/queries.ts`.

## 4. Renderizado y caché por ruta

| Ruta | Render | Caché | Control |
|---|---|---|---|
| `/`, `/academia`, `/academia/[slug]` | Estático | Revalidación on-demand desde un hook `afterChange` de Payload | Público |
| `/portafolio`, `/mi-historia`, `/contacto` | Estático | — | Público |
| `/checkout/[slug]` | Dinámico (sesión opcional) | Sin caché | Público |
| `/checkout/resultado` | Dinámico | Sin caché | Muestra solo el estado de la orden, nunca PII |
| `/login`, `/recuperar-contrasena`, `/activar-cuenta` | Dinámico | Sin caché | Público |
| `/mi-academia/**` | **Dinámico, siempre** (sin `generateStaticParams`) | Sin caché | `requireStudent` + `canAccessCourse` |
| `/gestion/**` | Dinámico | Sin caché | `requireStaff('admin')` |
| `/admin/**`, `/api/*` (Payload) | Payload | — | Auth y access control de Payload |
| `/api/webhooks/*` | Route Handler (runtime Node) | — | Firma HMAC |
| `/api/progress` | Route Handler | — | Cookie de sesión + inscripción |

Las funciones de sesión (`getStudent`) se envuelven en `React.cache()`, así se resuelven una sola vez por request aunque las usen el layout y la página.

## 5. Convenciones

| Tema | Convención |
|---|---|
| Archivos | kebab-case (`lesson-player.tsx`). Las colecciones de Payload siguen en PascalCase (`Lessons.ts`), como ya están. |
| Exports | Named exports. `export default` solo donde Next o Payload lo exigen. |
| Idioma | **Código** en inglés (identificadores, campos de colecciones, slugs de colecciones). **Rutas, copy y etiquetas del admin** en español. **Comentarios y docs** en español. |
| Datos hacia la UI | DTOs explícitos (`features/*/dto.ts`) con `select` y `depth: 0`. Nunca un documento de Payload crudo. |
| Errores | Las Server Actions devuelven `{ ok, error }` con mensajes para el usuario. Los Route Handlers usan códigos HTTP. Los detalles van a los logs y a Sentry, nunca al cliente. |
| Validación | zod en todo límite de confianza: input de actions, cuerpos de handlers y variables de entorno. |
| Variables de entorno | Solo se leen desde `lib/env.ts`, que las valida al arrancar. `NEXT_PUBLIC_*` es exclusivamente para lo que puede ser público. |
| Tipos | Generar `payload-types.ts` después de cada cambio de colección y versionarlo. |
| Marca de demo | `DemoBadge` se quita de cada pantalla cuando pasa a datos reales. |

## 6. Lo que deliberadamente no se agrega

- **No se mueve todo a `src/`:** sería un cambio grande sin beneficio.
- **No hay repositorios genéricos sobre Payload** (`CourseRepository`…): la Local API ya es esa capa. Una abstracción más duplicaría tipos sin agregar nada.
- **No hay contenedores de inyección de dependencias ni capas "use cases / controllers / presenters".** Una función por caso de uso en `features/*` alcanza.
- **No hay un "VideoProvider" abstracto con varias implementaciones.** Se aísla Mux en `lib/integrations/mux` y la entidad `video_assets` guarda el `provider`. Si un día se cambia, se reemplaza un módulo.
- **No hay barrel files** (`index.ts` que re-exporta todo): complican el tree-shaking y la separación cliente/servidor.
- **No hay API REST propia** para nuestro frontend: Server Components y Server Actions la hacen innecesaria.

## 7. Cómo llegar desde la estructura actual

Son pasos chicos, y cada uno deja la app funcionando:

1. Crear `lib/env.ts`, `lib/payload.ts` y `features/auth/session.ts`. Sumar `proxy.ts`.
2. Refactorizar `collections/` según [data-model.md](data-model.md) y crear la primera migración y el seed.
3. Mover `navbar`, `footer`, `student-header` y `whatsapp-button` a `components/layout/` (cambian solo los imports).
4. Por cada pantalla demo: reemplazar el import de `lib/mock/academia` por una función de `features/*/queries`, quitar `DemoBadge` y, en las privadas, quitar `generateStaticParams`.
5. `/gestion`: sacar la pestaña "Contenido" (la edición vive en `/admin`) y conectar Resumen, Alumnos y Ventas a `features/admin-metrics`.
6. Cuando ninguna pantalla dependa de `lib/mock/academia.ts`, pasarlo a `scripts/seed-data.ts`.
7. Limpieza final: `styles/`, secciones legacy sin uso y componentes shadcn sin uso.

# Roadmap de implementación

> **Estado:** **[Recomendado]**. Las etapas siguen el orden pedido (1 a 12), más una **Etapa 0** de decisiones y cuentas. Cada una incluye sus propios tests: la Etapa 12 endurece y cierra, no es el primer momento en que se prueba algo.

> **Avance al 2026-11-10.** Por pedido del negocio se postergaron la Etapa 0 (precios y cuentas) y la preparación del entorno, y se priorizó el happy path con sustitutos locales ([ADR-022](architecture-decisions.md#adr-022)).
>
> | Etapa | Avance |
> |---|---|
> | 1 · Fundamentos | ✅ `.env` ignorado, sin `ignoreBuildErrors`, `lib/env.ts`, Docker local · ⏳ ESLint y CI |
> | 2 · Base de datos | ✅ Colecciones, migración inicial y seed |
> | 3 · Auth | ✅ Email y contraseña, activación, recuperación, logout, **Google OAuth** (falta el cliente OAuth) |
> | 4 · Admin de cursos | ✅ `/admin` en español, con borradores |
> | 5 · Lecciones y recursos | ✅ PDFs de solo lectura con marca de agua |
> | 6 · Video | ✅ Cloudflare Stream firmado (falta la cuenta) · ⏳ subida directa y webhook |
> | 7 · Inscripciones | ✅ |
> | 8 · Progreso | ✅ |
> | 9 · Pagos | ✅ Orden y cumplimiento idempotente con simulador · ⏳ adaptador de Mercado Pago |
> | 10 · Dashboard del alumno | ✅ |
> | 11 · Dashboard admin (`/gestion`) | ⏳ |
> | 12 · Endurecimiento y lanzamiento | ⏳ (catálogo público desde la base, R2, rate limiting, deploy) |

## 1. Definición de MVP

**El MVP está listo cuando una persona puede, en producción y sin intervención manual:**

1. Ver la Academia con contenido y precios reales.
2. Pagar un nivel o la Academia Completa con Mercado Pago.
3. Recibir un email, activar su cuenta y entrar.
4. Ver los videos y PDFs **solo** de lo que compró, retomando donde dejó.
5. Ver su avance por curso.

**Y el admin puede** cargar y publicar contenido (videos incluidos), ver alumnos, órdenes y pagos, y otorgar, revocar o reenviar accesos.

| Dentro del MVP | Fuera del MVP |
|---|---|
| Etapas 0 a 10 completas | Certificados |
| Etapa 11 mínima: listados de Payload + acciones de soporte | Panel `/gestion` con KPIs y gráficos (Etapa 11 completa) |
| Etapa 12: lo marcado como MVP en [security.md](security.md) | Marca de agua, DRM, límite de sesiones, Stripe, cupones, categorías, cron de conciliación |

## 2. Dependencias

```mermaid
flowchart LR
  E0["0 · Decisiones<br/>y cuentas"] --> E1["1 · Fundamentos"]
  E1 --> E2["2 · Base de datos<br/>y modelo"]
  E2 --> E3["3 · Autenticación<br/>y autorización"]
  E2 --> E4["4 · Admin<br/>de cursos"]
  E4 --> E5["5 · Módulos<br/>y lecciones"]
  E5 --> E6["6 · Integración<br/>de video"]
  E3 --> E7["7 · Inscripciones<br/>y acceso"]
  E5 --> E7
  E6 --> E8["8 · Reproductor<br/>y progreso"]
  E7 --> E8
  E7 --> E9["9 · Pagos<br/>Mercado Pago"]
  E8 --> E10["10 · Dashboard<br/>del alumno"]
  E9 --> E10
  E9 --> E11["11 · Dashboard<br/>administrativo"]
  E10 --> E12["12 · Optimización, testing<br/>y despliegue"]
  E11 --> E12

  classDef critical fill:#7a5c1e,stroke:#d4b26a,color:#fff
  class E1,E2,E3,E7,E9,E12 critical
```

- **Camino crítico** (resaltado): 1 → 2 → 3 → 7 → 9 → 12. Es lo que hace falta para **cobrar y dar acceso**.
- **Camino de contenido**: 4 → 5 → 6 → 8. Puede avanzar en paralelo con 3, 7 y 9.
- **Oportunidad clave:** apenas terminan las Etapas 4 a 6, se despliega un entorno de staging para que **el cliente empiece a cargar sus videos y PDFs** mientras se construyen los pagos. Grabar y cargar contenido suele tardar más que programar.

Tamaño relativo: **S** (unos días) · **M** (alrededor de una semana) · **L** (más de una semana), para una persona. Es orientativo y no reemplaza una estimación.

---

## Etapa 0 · Decisiones de negocio y cuentas

- **Objetivo:** desbloquear todo lo que no depende del código.
- **Funcionalidades:** —
- **Dependencias:** ninguna.
- **Entregables:**
  - Respuestas a N1–N4, N8, N9, N12 y N13 de [architecture-overview.md §9](architecture-overview.md#9-cuestiones-pendientes-de-definición-negocio).
  - Validación de los ADR **Propuestos** ([architecture-decisions.md](architecture-decisions.md)).
  - Cuentas: Neon, Mercado Pago (vendedor + aplicación + usuarios de prueba), Mux, Cloudflare (R2), Resend (con dominio `wanzortatt.com` verificado por DNS), Vercel Pro y Sentry.
- **Criterios de aceptación:** precios, moneda y política de acceso definidos. Credenciales de prueba cargadas en Vercel (Preview y Development).
- **Riesgos:** las demoras del cliente bloquean el lanzamiento, no el desarrollo. Se mitiga trabajando con los supuestos documentados.

## Etapa 1 · Fundamentos y configuración

- **Tamaño:** S
- **Objetivo:** una base segura y verificable antes de escribir lógica de negocio.
- **Funcionalidades:**
  - `.env` en `.gitignore`.
  - `ignoreBuildErrors: false` y corrección de los errores de tipos que aparezcan.
  - ESLint (configuración de Next) para que `npm run lint` funcione.
  - `lib/env.ts` (zod + `server-only`) y `lib/payload.ts`.
  - Estructura de carpetas `features/` y `lib/integrations/`.
  - CI en GitHub Actions: typecheck, lint, build y tests.
  - Vitest para tests unitarios.
  - Sentry.
  - Región `gru1` en Vercel.
  - Verificar que los Route Handlers propios en `/api/...` conviven con el catch-all de Payload.
- **Dependencias:** Etapa 0 (al menos las cuentas de Vercel y Sentry).
- **Entregables:** PR con la configuración. CI en verde.
- **Criterios de aceptación:**
  - El build pasa sin `ignoreBuildErrors`.
  - Si falta una variable obligatoria, el arranque falla con un mensaje claro.
  - La CI corre en cada PR.
  - Un Route Handler de prueba en `/api/health` responde sin interferir con `/api/*` de Payload.
- **Riesgos:** pueden aparecer errores de tipos ocultos en la UI demo (son acotados). Compatibilidad entre Payload 3.90 y Next 16.3 (verificar el build completo con base de datos en la Etapa 2).

## Etapa 2 · Base de datos y modelo de entidades

- **Tamaño:** M
- **Objetivo:** el modelo de [data-model.md](data-model.md) funcionando en Postgres, con datos semilla.
- **Funcionalidades:**
  - Proyecto Neon (São Paulo) con integración a Vercel (ramas por preview).
  - **Decisión de `idType: uuid`** (ADR-004).
  - Refactor de `collections/`: `courses`, `video_assets`, `lesson_resources`, `payments`, `enrollments`, `lesson_progress`, `webhook_events`; rol en `users`; índices compuestos; hooks de normalización y de copia de curso.
  - Primera migración (`payload migrate:create`) y `payload-types.ts` generado.
  - `scripts/seed.ts` a partir de `lib/mock/academia.ts`, con el primer admin.
- **Dependencias:** Etapa 1.
- **Entregables:** migraciones versionadas, seed reproducible, `/admin` funcionando en local y en preview.
- **Criterios de aceptación:**
  - En una base vacía, `migrate` + `seed` deja 3 cursos, sus módulos y lecciones, y los 4 productos.
  - Insertar una inscripción o un pago duplicado falla por restricción única (test).
  - `/admin` no ofrece "crear primer usuario".
- **Riesgos:**
  - **`idType` es irreversible en la práctica:** hay que decidirlo antes de migrar.
  - El *schema push* de Payload en desarrollo puede divergir de las migraciones: se desactiva fuera de local.
  - Latencia de arranque de Neon si autosuspende: se desactiva el autosuspend en producción.

## Etapa 3 · Autenticación y autorización

- **Tamaño:** M
- **Objetivo:** sesiones reales para alumnos y staff, y helpers de autorización.
- **Funcionalidades:**
  - `features/auth/session.ts` (`getStudent`, `requireStudent`, `requireStaff`, memorizados por request).
  - Server Actions: `login`, `logout`, `requestPasswordReset`, `activateAccount`.
  - Página `/activar-cuenta`.
  - `proxy.ts` con redirección optimista.
  - Configuración de auth de Payload: intentos máximos, bloqueo, expiración de tokens, cookie Secure/HttpOnly/SameSite=Lax.
  - Adaptador de email de Payload con Resend y plantillas de recuperación y activación con la identidad visual del sitio.
  - `robots.ts` con exclusiones.
- **Reutiliza:** `login-form.tsx` y `recuperar-contrasena/page.tsx` (cambian el `onSubmit` y quitan `DemoBadge`).
- **Dependencias:** Etapa 2.
- **Entregables:** login, logout y recuperación funcionando de punta a punta en preview.
- **Criterios de aceptación:**
  - Credenciales inválidas → mensaje genérico. 5 fallos → bloqueo temporal.
  - Sin cookie, `/mi-academia` redirige a login y vuelve a la página original después de entrar.
  - Con cookie manipulada o vencida → login.
  - El email de recuperación llega y el link funciona una sola vez.
  - Un alumno no puede entrar a `/admin`.
- **Riesgos:** entregabilidad del email (SPF/DKIM del dominio). Cookies en dominios de preview de Vercel. Detalles de los helpers de login de Payload en Server Actions (probar temprano).

## Etapa 4 · Administración de cursos

- **Tamaño:** M
- **Objetivo:** que el staff gestione cursos y productos desde `/admin`, y que el sitio público lea de la base.
- **Funcionalidades:**
  - Colección `courses` con borradores, campos de copy de venta (Lexical), FAQ y portada.
  - `products` con precio en centavos.
  - Roles admin y editor en el access control.
  - Branding del admin (logo y colores).
  - Plugin de storage S3 apuntando a R2 para `media`.
  - Hook `afterChange` → `revalidatePath`.
  - `features/catalog/queries.ts`.
  - **Home, `/academia` y `/academia/[slug]` pasan del mock a la base.**
- **Dependencias:** Etapa 2.
- **Entregables:** catálogo real editable. El sitio público refleja los cambios al publicar.
- **Criterios de aceptación:**
  - Un editor crea un curso en borrador, que **no** aparece en el sitio.
  - Al publicarlo, aparece en menos de un minuto.
  - Un editor no ve órdenes ni pagos.
  - Las páginas públicas siguen siendo estáticas.
- **Riesgos:** renderizar texto Lexical manteniendo el diseño premium (componentes de serialización propios). Contenido real más largo que el mock, que puede romper layouts (probar a 390 px).

## Etapa 5 · Gestión de módulos y lecciones

- **Tamaño:** M
- **Objetivo:** el temario completo editable, con recursos protegidos.
- **Funcionalidades:**
  - `modules` y `lessons` (slug único por curso, `kind`, borradores, archivado, orden).
  - `lesson_resources` en un bucket **privado** de R2 con subida directa (client uploads) y control de acceso.
  - *Join fields* para ver módulos y lecciones dentro del curso en el admin.
  - Bloqueo del borrado si hay progreso o inscripciones.
  - `getPublicCurriculum()` (solo campos seguros).
- **Dependencias:** Etapa 4.
- **Entregables:** temario real en el detalle público y PDFs cargados.
- **Criterios de aceptación:**
  - El admin reordena módulos y lecciones.
  - El detalle público muestra los títulos pero `/api/lessons` sin sesión no devuelve `body`.
  - Un PDF de `lesson_resources` pedido sin sesión → 401/403.
  - Borrar una lección con progreso → bloqueado.
- **Riesgos:** configuración de URLs firmadas o del proxy de archivos con R2. UX de ordenamiento en el admin (evaluar `orderable`).

## Etapa 6 · Integración de videos

- **Tamaño:** M/L
- **Objetivo:** subir, procesar y preparar videos protegidos desde el admin.
- **Funcionalidades:**
  - Cuenta Mux con entornos dev y prod.
  - Colección `video_assets`.
  - **Campo de subida en el admin:** evaluar el plugin comunitario de Mux para Payload 3 frente a un componente propio con Direct Uploads.
  - `/api/webhooks/mux` con verificación de firma.
  - `lib/integrations/mux/tokens.ts` (firma de JWT).
  - Restricción por dominio.
  - Validación "no se publica una lección de video sin asset `ready`".
- **Dependencias:** Etapa 5.
- **Entregables:** un video subido desde el admin queda `ready` con su duración.
- **Criterios de aceptación:**
  - Una subida de 1 GB funciona desde una conexión doméstica (es reanudable).
  - El webhook actualiza el estado.
  - `stream.mux.com/<playback_id>.m3u8` sin token → 403. Con un token vencido → 403.
  - Publicar una lección con un video que todavía está procesando → error claro.
- **Riesgos:** complejidad del componente custom del admin (por eso se evalúa el plugin primero). Webhooks en local (túnel). Costo: configurar alertas de uso en Mux.

## Etapa 7 · Inscripciones y acceso a cursos

- **Tamaño:** M
- **Objetivo:** que el acceso al contenido dependa solo de `enrollments`.
- **Funcionalidades:**
  - `features/enrollment` (`canAccessCourse`, `getActiveCourseIds`, `grantEnrollment`, `revokeEnrollment`).
  - Control de acceso de `lessons`, `modules`, `lesson_resources` y `video_assets` basado en inscripciones (reemplaza `enrolledLevelAccess`).
  - Alta y baja manual desde el admin (solo admin).
  - `/mi-academia/[courseSlug]` y la vista bloqueada leen de la base.
  - **Se quita `generateStaticParams`** de las rutas privadas.
- **Dependencias:** Etapas 3 y 5.
- **Entregables:** aula conectada, con contenido visible según las inscripciones.
- **Criterios de aceptación:** tests de la **matriz de permisos** ([security.md §2](security.md#2-matriz-de-permisos)) en verde para páginas, actions y API REST: sin sesión, sin inscripción, inscripto, revocado, vencido y staff. Un alumno de Principiante que pide una lección de Profesional por URL ve la vista bloqueada.
- **Riesgos:** **`overrideAccess` por defecto de la Local API** (revisión dedicada). Consultas N+1 al armar el temario con progreso.

## Etapa 8 · Reproductor y seguimiento del progreso

- **Tamaño:** M
- **Objetivo:** reproducción real y progreso persistente.
- **Funcionalidades:**
  - `lesson-player` con Mux Player en lugar de `VideoPlayerMock`, conservando el diseño mediante theming.
  - Tokens firmados por request.
  - `startTime` con la posición guardada.
  - `/api/progress` con envío agrupado y `sendBeacon` al cerrar.
  - `markLessonComplete` (reemplaza el estado local de `CompleteLessonButton`).
  - Regla de completitud del 90 %.
  - Porcentaje en la barra lateral y en el curso.
  - Vista PDF real.
- **Dependencias:** Etapas 6 y 7.
- **Entregables:** lección completa de punta a punta.
- **Criterios de aceptación:**
  - Retoma con un margen de ±15 s.
  - Se marca completa sola al 90 %.
  - El porcentaje es correcto con lecciones de video, texto y PDF mezcladas.
  - Un `POST /api/progress` para una lección sin acceso → 403.
  - Funciona en Safari de iOS y en Chrome de Android.
- **Riesgos:** eventos del player en móviles (pantalla bloqueada, segundo plano). Volumen de escrituras (bajo a esta escala: unas 4 por minuto por alumno activo).

## Etapa 9 · Integración de pagos

- **Tamaño:** L
- **Objetivo:** cobrar y otorgar acceso automáticamente y sin duplicados.
- **Funcionalidades:**
  - `createCheckout` (Server Action con `POST`, que reemplaza el formulario `GET` de la demo).
  - Preferencia de Checkout Pro con `external_reference`, `notification_url` y `back_urls`.
  - `/api/webhooks/mercadopago` (firma → consulta del pago → `fulfillOrder` en transacción).
  - Alta del alumno + email de activación o de acceso.
  - `/checkout/resultado` (estado desde la base + conciliación con `payment_id`).
  - Reembolsos y contracargos → revocación.
  - `webhook_events`.
  - Bloqueo de compra si el alumno ya tiene todo.
  - Checkbox de términos.
- **Dependencias:** Etapa 7 (y la 3 para el email de activación).
- **Entregables:** compra completa en sandbox, de punta a punta.
- **Criterios de aceptación:**
  - Los casos aprobado, rechazado, pendiente → aprobado (efectivo) y reembolsado funcionan en sandbox.
  - Reenviar el mismo webhook 5 veces → un solo pago y una inscripción por curso.
  - Manipular el monto en el navegador → sin efecto.
  - Un webhook con firma inválida → 401 y sin cambios.
  - Desde "Pagar" hasta "veo mi curso" pasa menos de 1 minuto con la tarjeta de prueba.
- **Riesgos:**
  - Particularidades del sandbox de Mercado Pago (usuarios de prueba obligatorios, webhooks que no llegan a `localhost`).
  - Secretos de firma distintos por entorno.
  - Emails con errores de tipeo (se mitiga con el soporte de la Etapa 11).
  - Precios en ARS con inflación (son editables en el admin, no están en el código).

## Etapa 10 · Dashboard del alumno

- **Tamaño:** S/M
- **Objetivo:** que `/mi-academia` muestre la realidad del alumno.
- **Funcionalidades:**
  - Cursos con su porcentaje.
  - Tarjeta "Continuar donde dejaste".
  - Niveles bloqueados con CTA de compra.
  - Perfil (nombre, cambio de contraseña).
  - Historial de compras.
- **Reutiliza:** el diseño de `mi-academia/page.tsx` (métricas, tarjetas de nivel).
- **Dependencias:** Etapas 8 y 9.
- **Entregables:** dashboard sin datos mock.
- **Criterios de aceptación:**
  - Un alumno nuevo sin progreso ve un estado vacío claro.
  - Un alumno con varios cursos ve los porcentajes correctos.
  - El cambio de contraseña invalida las otras sesiones.
- **Riesgos:** bajos.

## Etapa 11 · Dashboard administrativo

- **Tamaño:** S (MVP) + M (completo)
- **Objetivo:** operar el negocio y dar soporte.
- **Funcionalidades MVP:**
  - Listados de alumnos, órdenes, pagos e inscripciones en `/admin`, con filtros y columnas útiles.
  - Acciones de soporte: reenviar acceso, corregir el email de una orden, alta y baja manual.
- **Funcionalidades completas (después del MVP):**
  - `/gestion` con `requireStaff('admin')`.
  - KPIs reales: ventas por período, alumnos por curso, pagos por estado, progreso medio.
  - Links a cada documento en `/admin`.
  - Se quita la pestaña "Contenido" (la edición vive en `/admin`).
- **Reutiliza:** la UI de `/gestion` (Resumen, Alumnos y Ventas).
- **Dependencias:** Etapa 9.
- **Entregables:** el admin resuelve los casos de soporte habituales sin tocar la base.
- **Criterios de aceptación:**
  - Un editor no accede a `/gestion`.
  - Los KPIs coinciden con las consultas de control.
  - "Reenviar acceso" envía un email nuevo con un token válido.
- **Riesgos:** confusión por tener dos back-offices: se mitiga con navegación cruzada clara entre `/gestion` y `/admin`.

## Etapa 12 · Optimización, testing y despliegue

- **Tamaño:** M
- **Objetivo:** lanzar con confianza.
- **Funcionalidades:**
  - Suite E2E con Playwright: compra en sandbox → activación → lección → progreso.
  - Revisión de la matriz de permisos.
  - Headers de seguridad.
  - Reglas de rate limit en Vercel Firewall.
  - Prueba de restauración de backups.
  - Optimización de imágenes (hoy `images.unoptimized: true`).
  - Lighthouse en las páginas públicas.
  - SEO: sitemap desde la base, `lib/site.ts` y datos estructurados actualizados a la Academia.
  - Páginas legales.
  - Credenciales de producción.
  - Alertas de Sentry para webhooks.
  - Limpieza de código sin uso.
- **Dependencias:** Etapas 10 y 11 (MVP).
- **Entregables:** producción en `www.wanzortatt.com` y checklist de [security.md §7](security.md#7-checklist-antes-del-lanzamiento) completo.
- **Criterios de aceptación:**
  - Una primera compra real con monto bajo, aprobada y reembolsada con éxito.
  - E2E en verde en la CI.
  - Sin errores sin tratar en Sentry durante 48 h de prueba.
- **Riesgos:** dependencias del cliente (contenido, textos legales). Diferencias entre las credenciales de sandbox y las de producción de Mercado Pago.

---

## 3. Después del MVP (backlog priorizable)

| Ítem | Disparador |
|---|---|
| `/gestion` completo con KPIs | Inmediatamente después del lanzamiento |
| Cron de conciliación de pagos pendientes | Primer caso de webhook perdido |
| Certificados (N7) | Decisión del negocio |
| Lección de muestra pública o registro abierto (N6) | Estrategia de captación |
| Marca de agua dinámica / límite de sesiones / DRM | Evidencia de cuentas compartidas o piratería |
| Jobs de Payload para reintentos de email | Fallas de envío recurrentes |
| CSP estricta, 2FA para staff | Hardening |
| Stripe | Ventas internacionales + entidad habilitada |
| Categorías, búsqueda | Catálogo de más de ~8 cursos |
| Ediciones de curso | Re-grabación con ediciones separadas (N15) |

# Visión general de la arquitectura

> **Estado:** propuesta v1, pendiente de revisión · 2026-11-09
> **Alcance:** Academia digital de Wanzor Tatt (plataforma de cursos online) dentro del repositorio `wanzor_tattoo`.

En toda la documentación, cada decisión lleva una de estas etiquetas:

| Etiqueta | Significado |
|---|---|
| **[Decidido]** | Ya tomada: requisito del cliente, implementación existente o aprobación anterior. Se documenta igual el porqué. |
| **[Recomendado]** | Propuesta de este análisis. **Pendiente de validación** antes de implementar. |
| **[A definir]** | Requiere información del negocio. Se documenta el supuesto con el que se trabaja mientras tanto. |

---

## 1. Contexto de negocio

- **Quién vende:** Wanzor Tatt (Juan Manuel, tatuador desde 2015). Hay **un solo instructor**.
- **Qué vende:** una Academia digital con tres cursos que forman una escalera de niveles (**Principiante**, **Intermedio**, **Profesional**) y un bundle, la **Academia Completa**, que es el CTA principal del sitio.
- **Dónde:** Argentina (es-AR). El cobro principal es con Mercado Pago.
- **Escala esperada [supuesto]:** de 3 a 6 cursos, decenas de lecciones por curso y cientos de alumnos (no decenas de miles). Esta escala justifica una arquitectura simple.
- **Requisitos explícitos del cliente** (propuesta comercial):
  1. El sitio deja de girar alrededor de las mentorías y gira alrededor de la Academia.
  2. Hay una cuenta individual por alumno.
  3. La secuencia es automática: **pago aprobado → cuenta habilitada → email → login → acceso**.
  4. El contenido se protege con autenticación y permisos, **no con links privados**.
  5. La administración es modular: videos, texto, imágenes y PDFs.

## 2. Atributos de calidad, en orden de prioridad

1. **Protección del contenido pago:** nadie sin inscripción ve videos ni PDFs.
2. **Corrección de pagos y accesos:** nunca se cobra sin dar acceso y nunca se da acceso sin cobro confirmado.
3. **Simplicidad operativa:** la mantiene un equipo chico, sin servidores propios ni infraestructura que vigilar.
4. **Mantenibilidad:** convenciones de Next.js y de Payload, y pocas abstracciones propias.
5. **Costo bajo y predecible** a la escala esperada.
6. **Experiencia premium:** la línea visual ya existe y no se negocia.

## 3. Estilo arquitectónico

**Monolito modular sobre Next.js, con Payload CMS embebido, desplegado en Vercel y apoyado en servicios gestionados para todo lo que no es el core del negocio.** **[Decidido]**

```mermaid
flowchart LR
  U["Visitantes, alumnos y staff"] --> APP
  subgraph APP["Una sola aplicación Next.js en Vercel"]
    direction TB
    FE["Páginas y componentes<br/>(Server y Client Components)"]
    BE["Server Actions y Route Handlers"]
    BIZ["Reglas de negocio<br/>features/*"]
    PL["Payload CMS<br/>datos · auth · admin"]
    FE --> BIZ
    BE --> BIZ
    BIZ --> PL
  end
  PL --> DB[("PostgreSQL")]
  BIZ --> EXT["Servicios gestionados<br/>Mercado Pago · Mux · R2 · Resend"]
  EXT -. "webhooks" .-> BE
```

Next.js cumple los dos roles:

- **Frontend:** Server Components para leer y renderizar, y Client Components solo donde hay interacción.
- **Backend:** Server Actions para las mutaciones que inicia nuestra propia UI, y Route Handlers para los que llaman desde afuera (webhooks, beacons de progreso).
- **Persistencia, autenticación y administración:** Payload CMS 3, que corre **dentro** del mismo proceso de Next.js (sin servidor aparte).

No se incorpora NestJS ni ningún backend separado. Hoy no hay ningún requisito (otros clientes de la API, procesos largos, equipos separados) que lo justifique. Ver [ADR-001](architecture-decisions.md#adr-001).

El detalle de componentes y comunicaciones está en [system-diagram.md](system-diagram.md).

## 4. Stack: propuesta inicial frente a recomendación

| Capa | Propuesta inicial | Lo que hay en el repo | Recomendación | Estado |
|---|---|---|---|---|
| Framework | Next.js + TypeScript | Next 16.3.6, React 19.2, TS 5.7 strict | Mantener | **[Decidido]** |
| Base de datos | PostgreSQL | Adaptador Postgres de Payload, sin instancia | PostgreSQL gestionado en **Neon**, región São Paulo | Motor **[Decidido]** · proveedor **[Recomendado]** |
| ORM / acceso a datos | Prisma | Payload (usa Drizzle internamente) | **Local API de Payload**. No sumar Prisma. | **[Decidido]** ([ADR-002](architecture-decisions.md#adr-002)) |
| Autenticación | Auth.js | Auth de Payload en `users` y `students` | **Auth de Payload** | **[Decidido]** ([ADR-002](architecture-decisions.md#adr-002)) |
| Administración | (no mencionada) | `/admin` de Payload + demo `/gestion` | `/admin` de Payload para editar y `/gestion` para métricas | **[Recomendado]** ([ADR-015](architecture-decisions.md#adr-015)) |
| Video | Mux o Cloudflare Stream | Bunny planificado (solo un campo de texto) | **Mux** con *signed playback*, detrás de la entidad `VideoAsset` | **[Recomendado]** ([ADR-008](architecture-decisions.md#adr-008)) |
| Pagos | Mercado Pago (Stripe a futuro) | Sin implementar | **Mercado Pago Checkout Pro** + webhooks. Stripe como punto de extensión. | **[Decidido]** ([ADR-009](architecture-decisions.md#adr-009)) |
| Archivos | Cloudflare R2 si hiciera falta | Vercel Blob planificado (comentario) | **R2 con bucket privado** vía el adaptador S3 de Payload | **[Recomendado]** ([ADR-011](architecture-decisions.md#adr-011)) |
| Email | (no mencionado) | Resend planificado | **Resend** | **[Decidido]** |
| UI | Tailwind + shadcn/ui | Tailwind 4 + shadcn | Mantener. Podar los componentes sin uso. | **[Decidido]** |
| Hosting | Vercel | Vercel Analytics | Vercel **plan Pro** (el plan Hobby no permite uso comercial) | **[Decidido]** · plan **[A definir]** |
| Validación | (no mencionada) | zod instalado, sin uso | zod en Server Actions, Route Handlers y variables de entorno | **[Recomendado]** |
| Observabilidad | (no mencionada) | Nada | Logs de Vercel + Sentry | **[Recomendado]** |

**¿Por qué no Prisma + Auth.js?** Payload ya resuelve en el repo el esquema, las migraciones, la autenticación (login, recuperación de contraseña, bloqueo por intentos), el control de acceso por documento y por campo, la subida de archivos, los borradores con historial de versiones y **un panel de administración completo**. Con Prisma + Auth.js habría que construir todo eso a mano. Además, sumar Prisma encima de Payload dejaría **dos ORMs dueños de las mismas tablas**, y Auth.js en paralelo, **dos sistemas de sesión**. El análisis completo, con las alternativas descartadas y los criterios para reconsiderar, está en [ADR-002](architecture-decisions.md#adr-002).

## 5. Cómo circula la información

Todo el sistema se puede explicar con cuatro caminos:

| Camino | Ejemplo | Recorrido |
|---|---|---|
| **1. Lectura pública** | Catálogo, detalle de un curso | Server Component → servicio de catálogo → Local API → Postgres. Las páginas son **estáticas** y se revalidan cuando el admin publica. |
| **2. Lectura privada** | Ver una lección | `proxy.ts` (redirección optimista si no hay cookie) → Server Component → `requireStudent()` → `canAccessCourse()` → Local API → **DTO mínimo** → Client Component (player con token firmado de vida corta). |
| **3. Mutación propia** | Login, iniciar una compra, marcar una lección como completada | Formulario → **Server Action** → validación con zod → verificación de sesión y permisos → servicio → Payload → `revalidatePath` o `redirect`. |
| **4. Evento externo** | Pago aprobado, video procesado | Proveedor → **Route Handler** → verificación de firma → consulta a la API del proveedor → servicio **idempotente** → Payload, en una transacción → efectos secundarios (email). |

Cada camino está diagramado paso a paso en [business-flows.md](business-flows.md).

## 6. Principios de diseño

1. **Una sola fuente de verdad para el acceso: la inscripción (`Enrollment`).** No se infiere de pagos, de URLs ni de nada que mande el cliente.
2. **El servidor decide y el cliente muestra.** Todo control de permisos se ejecuta en el servidor, en cada request. `proxy.ts` solo mejora la experiencia (redirige antes): no es una barrera de seguridad.
3. **Idempotencia en todo lo que dispara un tercero.** Un webhook puede llegar dos, diez o cero veces, y el resultado tiene que ser el mismo.
4. **Los secretos nunca salen del servidor.** Los módulos que los usan importan `server-only`.
5. **Payload es la capa de persistencia, no la capa de negocio.** Las reglas (quién accede, cómo se cumple una orden, cuándo se completa una lección) viven en `features/*`, se pueden probar y se pueden leer sin conocer Payload.
6. **Lo que Payload ya resuelve no se reconstruye:** auth, admin, uploads, borradores y versiones.
7. **Nada de colas, workers ni microservicios** mientras una métrica concreta no lo justifique. Ver [ADR-014](architecture-decisions.md#adr-014).

## 7. Actores

| Actor | Cómo se identifica | Qué puede hacer |
|---|---|---|
| **Visitante** | Sin sesión | Ver el sitio, el catálogo, los precios y los temarios (solo títulos). Comprar como invitado. |
| **Usuario registrado** | Sesión de `students` **sin** inscripciones activas | Lo mismo que el visitante, más su perfil. Aparece tras un reembolso o vencimiento, o si a futuro se habilita el registro abierto. |
| **Alumno inscripto** | Sesión de `students` **con** al menos una inscripción activa | Consumir **solo** los cursos en los que está inscripto, registrar su progreso, ver sus compras. |
| **Editor** | Sesión de `users` con `role = editor` | Crear, editar y publicar contenido en `/admin`. No ve pagos ni datos de alumnos. |
| **Administrador** | Sesión de `users` con `role = admin` | Todo lo anterior, más alumnos, órdenes y pagos, altas y bajas manuales de acceso, y gestión del staff. |

"Inscripto" **no es un rol**: es una relación entre un alumno y un curso. Un mismo alumno está inscripto en Principiante y no en Profesional. Por eso la autorización combina **roles para el staff** con **inscripciones por curso para los alumnos**.

## 8. Supuestos

1. Un solo instructor y catálogo chico (de 3 a 6 cursos).
2. Ventas mayormente en Argentina y en ARS, por Mercado Pago.
3. **Acceso de por vida** a los cursos comprados, incluidas las actualizaciones de contenido.
4. No hay registro abierto en el MVP: la cuenta nace con la compra (requisito del cliente).
5. No hay cursos gratuitos en el MVP. El modelo los soporta para el futuro.
6. Los niveles **no son correlativos**: se puede comprar Profesional sin haber hecho Principiante.
7. Si el alumno pide un reembolso, pierde el acceso.
8. Facturación fiscal (ARCA, ex AFIP) **fuera** de la plataforma en el MVP.

## 9. Cuestiones pendientes de definición (negocio)

| # | Pregunta | Impacto técnico | Supuesto mientras tanto |
|---|---|---|---|
| N1 | **Precios** de los 3 niveles y del bundle | Seed de `products`. Hoy la UI muestra "Próximamente". | — (bloquea el lanzamiento) |
| N2 | **Moneda:** ¿ARS, USD o ambas? | Mercado Pago Argentina cobra en ARS. Si el precio se fija en USD hay que convertirlo al crear el cobro y decidir el tipo de cambio. | ARS |
| N3 | **Vigencia del acceso:** ¿de por vida o N meses? | `enrollments.expires_at` | De por vida (`null`) |
| N4 | **¿Niveles correlativos?** | Validación en el checkout | No |
| N5 | **Upgrade al bundle** si ya se tiene algún nivel: ¿precio diferencial? | Cálculo de precio en el checkout | Precio completo. Si ya tiene **todos** los cursos, se bloquea la compra. |
| N6 | **Contenido gratuito** (lección de muestra, curso gratuito, lead magnet) | `lessons.is_free_preview`, registro abierto, `products` con precio 0 | Ninguno en el MVP |
| N7 | **Certificados** | Entidad `certificates`, generación de PDF | Fuera del MVP (el modelo queda listo) |
| N8 | **Política de reembolso** y plazo | Revocación de acceso | Reembolso o contracargo revoca el acceso |
| N9 | **Cuotas sin interés** y **pagos en efectivo** (Rapipago / Pago Fácil) | Configuración de la preferencia de Mercado Pago. El efectivo implica pagos "pendientes" durante días. | Medios por defecto de Mercado Pago, efectivo incluido |
| N10 | **Facturación** (ARCA) | Posible integración futura | Manual, fuera de la plataforma |
| N11 | **Compartir cuentas:** ¿límite de dispositivos o sesiones? | Gestión de sesiones | Sin límite en el MVP |
| N12 | **Términos, privacidad (Ley 25.326) y reembolsos** | Páginas legales y checkbox en el checkout | — (bloquea el lanzamiento) |
| N13 | **Datos que se piden en el checkout** | Formulario y modelo | Nombre y email |
| N14 | **¿Un editor puede publicar o solo un admin?** | Access control | Puede publicar |
| N15 | **Política de versiones** de un curso re-grabado | Ver [data-model.md §6](data-model.md#6-versionado-de-cursos) | Los alumnos acceden siempre a la versión vigente |

La lista consolidada para el cliente sigue en `PENDIENTES-ACADEMIA.md`. Esta tabla agrega el impacto técnico de cada punto.

## 10. Evolución prevista

| Disparador | Cambio arquitectónico |
|---|---|
| Más de un instructor | Entidad `Instructor`, permisos por curso, posible reparto de ingresos |
| Catálogo de más de ~8 cursos | Entidad `Category`, filtros y búsqueda |
| Ventas fuera de Argentina | Stripe como segundo `provider` en `payments`, con su propio webhook y el mismo `fulfillOrder`. Requiere una entidad legal habilitada para Stripe. |
| Piratería detectada | Marca de agua dinámica con el email del alumno, límite de sesiones concurrentes, DRM de Mux |
| Fallas recurrentes de emails o webhooks tardíos | Jobs de Payload + Vercel Cron para reintentos y conciliación |
| Re-grabación mayor de un curso con ediciones separadas | Entidad `CourseEdition` ([data-model.md §6](data-model.md#6-versionado-de-cursos)) |
| App móvil | La API REST de Payload ya existe. Faltaría la auth por token para clientes nativos. |
| Comunidad | Comentarios y preguntas por lección |

Ninguno de estos cambios obliga a reescribir: todos se suman a la estructura propuesta.

## 11. Mapa de la documentación

| Documento | Contenido |
|---|---|
| [README.md](README.md) | Índice y resumen ejecutivo |
| [current-state-audit.md](current-state-audit.md) | Fase 1: auditoría del repositorio |
| **architecture-overview.md** | Este documento |
| [system-diagram.md](system-diagram.md) | Diagrama general, responsabilidades y comunicaciones |
| [business-flows.md](business-flows.md) | Flujos de negocio diagramados |
| [data-model.md](data-model.md) | Modelo relacional y diagrama ER |
| [project-structure.md](project-structure.md) | Organización del código en Next.js |
| [security.md](security.md) | Riesgos y medidas (MVP y posteriores) |
| [implementation-roadmap.md](implementation-roadmap.md) | Etapas, dependencias y criterios de aceptación |
| [architecture-decisions.md](architecture-decisions.md) | Registro de decisiones (ADR) |

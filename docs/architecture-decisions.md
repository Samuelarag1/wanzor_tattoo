# Registro de decisiones de arquitectura (ADR)

> Cada decisión registra su contexto, la alternativa elegida, las descartadas y cuándo conviene reconsiderarla.
>
> **Estados:** **Aceptada** (decidida: requisito, implementación existente o aprobación anterior) · **Propuesta** (recomendación de este análisis, **pendiente de validación**) · **Reemplazada**.
>
> **Actualización 2026-11-10:** con el pedido de armar la arquitectura y probar el happy path, se implementaron las decisiones marcadas como *Implementada*. El negocio definió **Cloudflare Stream** para video (ADR-018, reemplaza a ADR-008), **Google OAuth 2.0** para el login (ADR-019) y **PDFs de solo lectura sin descarga** (ADR-020, ADR-021). Precios y preparación del entorno (cuentas, Neon, Vercel) quedan para después.

| ADR | Decisión | Estado |
|---|---|---|
| [001](#adr-001) | Monolito modular sobre Next.js, sin backend separado | Aceptada |
| [002](#adr-002) | Payload CMS 3 para persistencia, auth y admin (en lugar de Prisma + Auth.js) | Aceptada |
| [003](#adr-003) | PostgreSQL gestionado en Neon, en São Paulo | Propuesta |
| [004](#adr-004) | Identificadores UUID | Aceptada · implementada |
| [005](#adr-005) | Dos colecciones de identidad. Rol solo para staff. "Inscripto" se deriva. | Aceptada (+ ajuste propuesto) |
| [006](#adr-006) | Producto (lo que se vende) separado de Curso (lo que se consume) | Aceptada |
| [007](#adr-007) | Order, Payment y Enrollment separados. Enrollment es la fuente de verdad del acceso. | Aceptada · implementada |
| [008](#adr-008) | Mux con *signed playback* como proveedor de video | Reemplazada por ADR-018 |
| [009](#adr-009) | Mercado Pago Checkout Pro. El webhook verificado es la única fuente de verdad. | Aceptada |
| [010](#adr-010) | Checkout como invitado. La cuenta se crea al aprobarse el pago. | Aceptada |
| [011](#adr-011) | Archivos en Cloudflare R2 (bucket privado) vía el adaptador S3 de Payload | Propuesta (en desarrollo: disco local) |
| [012](#adr-012) | Emails transaccionales con Resend | Aceptada |
| [013](#adr-013) | Progreso calculado al leer. Video completo al 90 %. | Aceptada · implementada |
| [014](#adr-014) | Sin colas ni workers en el MVP | Aceptada |
| [015](#adr-015) | Edición en `/admin` de Payload. `/gestion` solo para métricas. | Propuesta |
| [016](#adr-016) | Versionado con borradores + archivado. Sin ediciones de curso en el MVP. | Aceptada · implementada |
| [017](#adr-017) | Renombrar `levels` → `courses` y los campos a inglés antes de migrar | Aceptada · implementada |
| [018](#adr-018) | Cloudflare Stream con URLs firmadas como proveedor de video | Aceptada (negocio) · implementada |
| [019](#adr-019) | Google OAuth 2.0 propio, emitiendo la sesión nativa de Payload | Aceptada (negocio) · implementada |
| [020](#adr-020) | PDFs de solo lectura: render en el servidor con marca de agua, sin descarga | Aceptada (negocio) · implementada |
| [021](#adr-021) | Bloqueo de consola y atajos: solo disuasivo; la protección real está en el servidor | Aceptada · implementada |
| [022](#adr-022) | Adaptadores de desarrollo (pagos, video, email) bloqueados en producción | Aceptada · implementada |

---

<a id="adr-001"></a>
## ADR-001 · Monolito modular sobre Next.js

- **Estado:** Aceptada
- **Contexto:** el pedido plantea usar Next.js como solución fullstack y evitar NestJS salvo justificación. El equipo es chico, el catálogo es chico y no hay otros clientes de la API (app móvil, terceros).
- **Decisión:** una sola aplicación Next.js 16 (App Router) desplegada en Vercel. Server Components para leer, Server Actions para mutaciones propias, Route Handlers para webhooks. Las capas lógicas se separan por carpetas (`features/`, `lib/integrations/`, `collections/`), no por servicios.
- **Alternativas descartadas:**
  - **Backend NestJS separado:** duplica el deploy, la auth y los tipos, y suma latencia de red interna. Solo se justificaría con procesos largos, varios clientes de API o equipos independientes.
  - **Microservicios (pagos, video, contenido):** complejidad operativa sin ningún beneficio a esta escala.
- **Consecuencias:** un solo deploy, tipos compartidos de punta a punta y menos superficie de ataque. Como contrapartida, las tareas largas quedan sujetas al límite de duración de las funciones serverless. Hoy no hay ninguna: la transcodificación la hace Mux y el cobro, Mercado Pago.
- **Reconsiderar si:** aparecen procesos de más de unos minutos, una app móvil con necesidades propias o más de un equipo trabajando en paralelo.

<a id="adr-002"></a>
## ADR-002 · Payload CMS 3 para persistencia, autenticación y administración

- **Estado:** Aceptada (septiembre de 2026, cuando se eligió entre construir dentro de Next.js o usar un LMS SaaS). **Este análisis la ratifica** frente a la propuesta Prisma + Auth.js.
- **Contexto:** la propuesta inicial menciona Prisma y Auth.js. El repositorio **ya integra Payload 3.90** en el mismo proyecto Next.js, con 8 colecciones y control de acceso. El requisito del cliente incluye una "administración modular de videos, texto, imágenes y PDFs".
- **Decisión:** Payload es la capa de persistencia (esquema, migraciones, Local API), de autenticación (alumnos y staff) y de administración (`/admin`). No se agregan Prisma ni Auth.js.
- **Qué aporta Payload que Prisma + Auth.js no:**

  | Necesidad | Payload | Prisma + Auth.js |
  |---|---|---|
  | Esquema y migraciones en Postgres | ✔ (Drizzle por debajo) | ✔ (Prisma) |
  | Login con email y contraseña, hash, bloqueo por intentos, recuperación | ✔ incluido | Auth.js *Credentials* deja en manos propias el almacenamiento de contraseñas, el rate limiting y la recuperación |
  | Control de acceso por documento y por campo | ✔ declarativo | A mano |
  | **Panel de administración** (CRUD, relaciones, orden, texto enriquecido, uploads) | ✔ incluido | **Construirlo entero** (la parte más cara de un LMS) |
  | Borradores, publicación e historial de versiones | ✔ | A mano |
  | Uploads con adaptadores S3/R2 | ✔ | A mano |
  | Tipos TypeScript generados | ✔ | ✔ |

- **Alternativas descartadas:**
  - **Prisma + Auth.js + admin propio:** hay que construir y mantener todo lo de la tabla anterior. Además, **convivir** con Payload sería peor: dos ORMs dueños de las mismas tablas (migraciones que divergen) y dos sistemas de sesión. Desde septiembre de 2025 Auth.js lo mantiene el equipo de Better Auth, que recomienda Better Auth para proyectos nuevos.
  - **Prisma + Better Auth + admin propio:** resuelve mejor la auth, pero el admin sigue siendo a medida.
  - **Supabase (DB + auth):** buena auth y buen Postgres, pero sin panel de contenido. Sumaría un proveedor más.
  - **LMS SaaS (Hotmart, Teachable, Thinkific):** descartado en septiembre de 2026 por comisiones o licencias recurrentes, menor control de la experiencia de marca (requisito de calidad visual) y dependencia de su modelo de pagos.
- **Consecuencias:**
  - ✔ Ahorra semanas de desarrollo en las Etapas 3, 4, 5 y 11.
  - ✔ Un solo lugar para el esquema y el control de acceso.
  - ✘ Curva de aprendizaje de Payload y acople a sus convenciones.
  - ✘ La Local API ignora el control de acceso por defecto (riesgo mitigado en [security.md §4](security.md#4-riesgos-propios-de-payload)).
  - ✘ Las consultas agregadas complejas requieren SQL vía `payload.db.drizzle`.
  - ✘ Payload sacó versiones 3.x con frecuencia: hay que fijar versiones y actualizar con criterio.
  - Payload fue adquirido por Figma en junio de 2025 y sigue siendo MIT y open source. Como se autohospeda, el producto no depende de su nube.
- **Reconsiderar si:** el panel de Payload resulta insuficiente para el flujo del cliente, o las limitaciones de consulta se vuelven un cuello de botella. La salida sería mantener Postgres (el esquema es SQL estándar) y reemplazar la capa de acceso, no los datos.

<a id="adr-003"></a>
## ADR-003 · PostgreSQL gestionado en Neon, en São Paulo

- **Estado:** Propuesta
- **Contexto:** hace falta un Postgres gestionado, con backups, previews por PR y baja latencia hacia Argentina. Docker no está instalado en la máquina de desarrollo.
- **Decisión:** Neon, vía la integración de Vercel, en la región AWS `sa-east-1`, con las funciones de Vercel en `gru1`. Una rama de base por cada preview. Pooler de conexiones.
- **Alternativas:**
  - **Supabase Postgres:** válido, pero suma servicios que no se usan.
  - **Railway / Render:** sin ramas por PR.
  - **Postgres local en Docker:** sigue siendo útil para desarrollo, pero no resuelve producción.
- **Consecuencias:** previews con datos aislados y *point-in-time restore*. Hay que desactivar el autosuspend en producción (arranque en frío) y verificar la región y la retención de backups según el plan.
- **Reconsiderar si:** el costo o los límites del plan no acompañan el crecimiento.

<a id="adr-004"></a>
## ADR-004 · Identificadores UUID

- **Estado:** Aceptada · implementada en la primera migración (`migrations/20261110_072832_initial.ts`).
- **Contexto:** Payload con Postgres usa por defecto IDs enteros autoincrementales.
- **Decisión:** `idType: 'uuid'` en el adaptador.
- **Por qué:** los IDs secuenciales permiten enumerar (`/api/orders/41`, `/42`…) y revelan volúmenes de venta. El ID de la orden viaja a Mercado Pago como `external_reference`. Los UUID no exponen nada.
- **Alternativa:** enteros + un campo público aleatorio. Funciona, pero agrega columnas y es fácil equivocarse de campo.
- **Consecuencias:** índices algo más grandes (irrelevante a esta escala) y URLs internas más largas. Las URLs públicas usan slugs.

<a id="adr-005"></a>
## ADR-005 · Dos colecciones de identidad; rol solo para staff

- **Estado:** Aceptada (ya implementada), con un ajuste propuesto: el campo `role`.
- **Contexto:** el pedido menciona "Role o mecanismo de permisos" y cuatro actores: visitante, registrado, inscripto y administrador.
- **Decisión:**
  - `users` (staff) y `students` (alumnos) son colecciones con auth **separadas**. Solo `users` entra al `/admin`.
  - `users.role`: `admin` o `editor`.
  - **"Inscripto" no es un rol**: es tener una inscripción activa en un curso concreto (ver ADR-007). "Registrado" es un alumno sin inscripciones activas.
- **Alternativas descartadas:**
  - **Una sola colección `users` con roles `student`, `editor` y `admin`:** permite promover usuarios, pero un error de access control podría abrir el `/admin` a alumnos.
  - **Tablas `roles` / `permissions`:** sobrearquitectura para dos roles fijos.
- **Consecuencias:** aislamiento fuerte del back-office. Una persona del staff que quiera probar el aula como alumna necesita una segunda cuenta (aceptable).

<a id="adr-006"></a>
## ADR-006 · Producto separado de Curso

- **Estado:** Aceptada (ya implementada como `products` y `levels`).
- **Contexto:** se venden tres niveles sueltos y un bundle que incluye los tres.
- **Decisión:** `products` (precio, moneda, si está activo) otorga uno o más `courses` (contenido). Las inscripciones son siempre por curso.
- **Alternativa descartada:** precio dentro del curso y el bundle como "curso especial", que obliga a duplicar contenido o a crear reglas especiales.
- **Consecuencias:** combos, promociones o cambios de precio sin tocar el contenido. El acceso queda uniforme: el bundle crea tres inscripciones.

<a id="adr-007"></a>
## ADR-007 · Order, Payment y Enrollment separados

- **Estado:** Aceptada · implementada (`collections/Orders.ts`, `Payments.ts`, `Enrollments.ts`, `features/checkout/fulfillment.ts`).
- **Contexto:** hoy `orders` exige un `mpPaymentId` único y el acceso se calcula a partir de las órdenes aprobadas. Pero la orden tiene que existir **antes** del pago (es el `external_reference`), una orden puede tener varios intentos de pago, y el acceso puede venir de un alta manual, de un curso gratuito o perderse por un reembolso.
- **Decisión:**
  - `orders`: la intención de compra (qué, cuánto, quién), con snapshot.
  - `payments`: cada transacción del proveedor. Única por (provider, provider_payment_id).
  - `enrollments`: el acceso, único por (alumno, curso). Es **la única tabla que consulta el control de acceso**.
- **Consecuencias:** idempotencia garantizada por la base de datos, trazabilidad completa (inscripción → orden → pagos) y un modelo listo para Stripe. Implica tres colecciones en lugar de una.

<a id="adr-008"></a>
## ADR-008 · Mux con *signed playback* como proveedor de video

- **Estado:** **Reemplazada por [ADR-018](#adr-018)** (el negocio eligió Cloudflare Stream el 2026-11-10). Se conserva el análisis como referencia.
- **Contexto:** hacen falta streaming adaptativo, protección contra acceso directo, subida desde el admin, notificación de "listo" y eventos del player para medir el progreso. Escala estimada: unos 700 minutos de contenido (3 cursos × ~15 lecciones × ~15 min) y unos 50.000 minutos vistos por mes (≈150 alumnos activos). **[Supuesto]**
- **Comparación** (precios de las páginas oficiales consultadas en noviembre de 2026; **verificar al contratar**):

  | Criterio | **Mux** | Cloudflare Stream | Bunny Stream |
  |---|---|---|---|
  | Protección | Signed playback (JWT RS256 firmado localmente), restricción por dominio, DRM opcional | Signed URLs (JWT firmado localmente o endpoint `/token`), restricción de orígenes | Token de embed (SHA-256 de clave + video + expiración), referrers |
  | Subida desde el admin | Direct Uploads (URL de un solo uso, reanudable) | Direct Creator Uploads (tus) | API / TUS |
  | Webhooks de estado | Sí, firmados | Sí | Sí |
  | Player y eventos para el progreso | Mux Player (React), eventos HTML5 nativos | iframe (eventos vía SDK) o HLS con player propio | iframe (eventos vía postMessage) |
  | Precio | Almacenamiento desde ~US$0,0024–0,003/min/mes. **100.000 min de entrega gratis por mes**, después ~US$0,0008–0,001/min. | US$5 por cada 1.000 min almacenados (prepago) + US$1 por cada 1.000 min entregados | Por GB almacenado y entregado. Muy barato a gran escala, con tarifa según la región. |
  | **Estimación MVP** | **≈ US$2/mes** | ≈ US$55/mes | Bajo. Calcular con las tarifas de LatAm. |
  | Ecosistema | SDK Node oficial, guías de Next.js, plugin comunitario para Payload 3 | Misma cuenta que R2 | Ya contemplado en el plan anterior |

- **Decisión:** Mux, con assets solo `signed`, JWT de vida corta firmado en el servidor y Mux Player en el aula. Los datos del proveedor quedan aislados en `video_assets` (con `provider`) y en `lib/integrations/mux`.
- **Por qué Mux:**
  1. Eventos nativos del player, que simplifican el seguimiento del progreso frente a un iframe.
  2. Firma local de tokens, sin llamada de red por reproducción.
  3. Subida directa reanudable desde el navegador.
  4. A la escala del MVP es el más barato gracias a la entrega gratuita.
  5. Si aparece piratería, ofrece un camino de endurecimiento (DRM).
- **Alternativas:**
  - **Cloudflare Stream:** segunda opción sólida y precio muy predecible. Conviene si se prioriza unificar proveedor con R2.
  - **Bunny Stream:** la más barata a gran volumen, pero el embed por iframe complica medir el progreso y las garantías son más débiles.
  - **Videos en R2 o Vercel Blob sin transcodificar:** sin streaming adaptativo y fáciles de descargar. Descartado.
- **Consecuencias:** costo en USD. El plan gratuito de Mux (10 videos) no alcanza: hace falta el plan de pago por uso. Hay que configurar alertas de uso.
- **Reconsiderar si:** la entrega supera de forma sostenida ~500.000 min/mes (comparar costos de nuevo) o si se exige DRM desde el inicio.

<a id="adr-009"></a>
## ADR-009 · Mercado Pago Checkout Pro; el webhook verificado es la fuente de verdad

- **Estado:** Aceptada (Mercado Pago, septiembre de 2026). Los detalles de integración son una propuesta.
- **Contexto:** el vendedor está en Argentina. Stripe no opera con cuentas de negocio radicadas en Argentina. El pedido exige no confiar en el frontend para confirmar pagos.
- **Decisión:**
  - **Checkout Pro** (redirección al checkout de Mercado Pago): sin datos de tarjeta en nuestro servidor, con cuotas y medios locales resueltos.
  - El acceso se otorga **solo** desde `fulfillOrder`, que se ejecuta con el estado consultado **en la API de Mercado Pago** (después de verificar la firma del webhook o al conciliar desde la página de resultado).
  - Idempotencia por restricciones únicas ([data-model.md](data-model.md)).
- **Alternativas descartadas:**
  - **Checkout API / Bricks (formulario embebido):** más control visual, pero más alcance de cumplimiento y más trabajo.
  - **Confiar en las `back_urls`:** el comprador puede cerrar el navegador o manipular los parámetros.
- **Extensión a Stripe:** `payments.provider = stripe`, un Route Handler `/api/webhooks/stripe` y el mismo `fulfillOrder`. Requiere una entidad legal habilitada (por ejemplo, en EE. UU.) y solo tiene sentido para ventas internacionales.

<a id="adr-010"></a>
## ADR-010 · Checkout como invitado; la cuenta nace con el pago

- **Estado:** Aceptada (requisito del cliente: "pago aprobado → cuenta habilitada → email → login → acceso").
- **Decisión:** en el checkout se pide nombre y email (o se usa la sesión, si existe). Al aprobarse el pago se busca o se crea el alumno por email y se envía un link de activación que reutiliza el mecanismo de recuperación de contraseña de Payload. Si el email ya tenía cuenta, solo se suman las inscripciones.
- **Alternativa:** registro obligatorio antes de pagar. Simplifica la relación orden ↔ alumno, pero agrega fricción justo antes del pago y contradice el flujo pedido.
- **Consecuencias:** hay que resolver los emails mal escritos (soporte: corregir y reenviar). Comprar "para" el email de otra persona es inofensivo, porque el acceso llega a esa casilla. El registro abierto queda disponible como opción futura (N6).

<a id="adr-011"></a>
## ADR-011 · Archivos en Cloudflare R2 (bucket privado)

- **Estado:** Propuesta. El plan anterior mencionaba Vercel Blob, sin implementación.
- **Contexto:** hay dos tipos de archivo. Las **imágenes públicas** (portadas, fotos) y los **PDFs pagos**, que no pueden tener una URL pública ni adivinable. El disco de Vercel es efímero.
- **Decisión:** R2 con el adaptador S3 de Payload. Los recursos protegidos (`lesson_resources`) van a un bucket privado y se entregan a través del endpoint de archivos de Payload (que aplica el access control) o con URL firmada de pocos minutos. Las imágenes públicas pueden ir al mismo proveedor. Subidas directas desde el navegador (client uploads) para esquivar el límite de 4,5 MB de las funciones.
- **Alternativas:**
  - **Vercel Blob:** integración nativa, pero orientado a URLs públicas. Para los PDFs pagos habría que garantizar que nunca se exponga la URL directa.
  - **Vercel Blob para imágenes + R2 para PDFs:** dos proveedores para un mismo problema. Descartado por simplicidad.
- **Consecuencias:** sin costo de egreso y un único proveedor de archivos. Hay que crear una cuenta de Cloudflare y configurar tokens limitados por bucket.

<a id="adr-012"></a>
## ADR-012 · Emails transaccionales con Resend

- **Estado:** Aceptada
- **Decisión:** Resend como adaptador de email de Payload y para los envíos propios (activación, acceso, comprobante). El dominio `wanzortatt.com` se verifica con SPF y DKIM.
- **Regla:** el email **nunca** es parte de la transacción de negocio. Se envía después del commit, y si falla, el acceso igual queda otorgado y se puede reenviar.
- **Alternativas:** Postmark, SES (más configuración) o SMTP de Gmail (entregabilidad pobre y límites).

<a id="adr-013"></a>
## ADR-013 · Progreso calculado al leer; video completo al 90 %

- **Estado:** Aceptada · implementada (`features/learning/progress.ts`, beacon `POST /api/aula/progreso` cada 15 s, al pausar y al salir de la página)
- **Decisión:** solo se persiste `lesson_progress`. El porcentaje del curso se calcula con una consulta agregada cuando se necesita. Una lección de video se considera completa al llegar al 90 % de la duración real del asset, con el evento `ended` o por marca manual.
- **Alternativa descartada:** guardar el porcentaje en `enrollments` y actualizarlo en cada evento. Es más rápido de leer, pero se desincroniza cuando se publica o archiva contenido.
- **Consecuencias:** siempre correcto, aunque cambie el temario. Costo de consulta despreciable a esta escala. Si `/gestion` necesitara agregados masivos, se puede sumar una vista materializada.

<a id="adr-014"></a>
## ADR-014 · Sin colas ni workers en el MVP

- **Estado:** Aceptada
- **Contexto:** los procesos asíncronos reales son tres: webhooks de pago, webhooks de video y envío de emails.
- **Decisión:** se procesan dentro del request del webhook, que es corto: consultar el pago y escribir en la base tarda bastante menos que el timeout de Mercado Pago. La robustez sale de la **idempotencia**, los **reintentos del proveedor** y la **conciliación** al volver del checkout.
- **Evolución:** si fallan emails o webhooks de forma recurrente, se usan los **Jobs de Payload** (cola persistida en la misma base) ejecutados por **Vercel Cron**. Sin Redis, SQS ni workers.

<a id="adr-015"></a>
## ADR-015 · Edición en `/admin`; `/gestion` solo para métricas

- **Estado:** Propuesta
- **Contexto:** existe una demo de `/gestion` con muy buen diseño (Resumen, Contenido, Alumnos, Ventas), y Payload ya ofrece un `/admin` completo.
- **Decisión:**
  - **Toda la edición** (cursos, módulos, lecciones, videos, PDFs, productos, inscripciones manuales) vive en `/admin` de Payload, con branding propio.
  - **`/gestion`** queda como tablero **de lectura** para el admin (KPIs, ventas, alumnos), con links a cada documento en `/admin`. Se elimina su pestaña "Contenido".
- **Alternativas:**
  - **Construir todo el CRUD en `/gestion`:** duplica lo que Payload ya hace (formularios, validación, uploads, orden, versiones).
  - **Llevar los KPIs a una vista custom dentro de `/admin`:** una sola interfaz, pero se pierde el diseño ya aprobado y la personalización cuesta más.
- **Consecuencias:** hay dos interfaces para el staff, mitigado con navegación cruzada. `/gestion` completo puede quedar después del MVP ([roadmap, Etapa 11](implementation-roadmap.md#etapa-11--dashboard-administrativo)).

<a id="adr-016"></a>
## ADR-016 · Versionado con borradores y archivado

- **Estado:** Aceptada · implementada (`versions.drafts` en `courses` y `lessons`, campo `archivedAt`)
- **Decisión:**
  - Borradores y versiones de Payload en `courses` y `lessons`.
  - Contenido con progreso: se **archiva**, no se borra.
  - Reemplazar un video crea un `video_asset` nuevo en la misma lección.
  - Todos los inscriptos ven la versión vigente.
- **Alternativa diferida:** `course_editions` con inscripciones por edición ([data-model.md §6](data-model.md#6-versionado-de-cursos)), solo si el negocio decide separar ediciones (N15).

<a id="adr-017"></a>
## ADR-017 · Renombrar `levels` → `courses` antes de migrar

- **Estado:** Aceptada · implementada. Las rutas del aula pasaron de `[levelSlug]` a `[courseSlug]` (la URL pública no cambia). El campo `difficulty` no se agregó todavía: el ícono y el orden alcanzan para los tres niveles.
- **Contexto:** "nivel" es el nombre comercial de los tres cursos actuales, pero un futuro curso puede no ser un nivel (por ejemplo, un workshop de una técnica). Además, algunos campos están en español (`resultado`, `paraQuien`) y el resto del código está en inglés.
- **Decisión:** la colección pasa a llamarse `courses`, con un campo `difficulty` opcional y los campos en inglés. Las etiquetas del admin y el copy siguen en español ("Nivel", "Qué vas a conseguir").
- **Por qué ahora:** no hay base de datos. Después de la primera migración, renombrar implicaría migrar datos.
- **Alternativa:** dejar `levels`. Es funcional, pero arrastra la ambigüedad a todo el código nuevo.

<a id="adr-018"></a>
## ADR-018 · Cloudflare Stream con URLs firmadas como proveedor de video

- **Estado:** Aceptada (decisión del negocio, 2026-11-10) · implementada. Reemplaza a [ADR-008](#adr-008).
- **Contexto:** el negocio eligió Cloudflare para alojar y proteger los videos. Ya figuraba como segunda opción sólida en ADR-008 y comparte cuenta con R2 ([ADR-011](#adr-011)).
- **Decisión:**
  - Cada video queda con **`requireSignedURLs: true`** y **`allowedOrigins`** limitado a nuestro dominio (lo configura el hook de `video-assets` al guardar). Cloudflare no ofrece descarga MP4 salvo que se habilite explícitamente, y acá nunca se habilita.
  - El servidor firma el token **localmente** (JWT RS256 con la *signing key* de Stream, sin llamar a la API por reproducción), **solo después de verificar la inscripción**, con vencimiento de `max(2 h, 3 × duración)` y `downloadable: false`.
  - En el aula se usa el player oficial (`@cloudflare/stream-react`, un iframe) con el token como `src`. Sus eventos (`timeupdate`, `pause`, `ended`) alimentan el progreso. Si el token vence con la pestaña abierta, el player pide uno nuevo con `router.refresh()`.
  - Carga del contenido (MVP): el staff sube el video en el panel de Cloudflare y pega el **Video ID** en `/admin → Videos`. Al guardar se protege y se traen estado y duración.
- **Alternativas descartadas:** Mux (ADR-008, la recomendación anterior: más barato a esta escala y con eventos nativos, pero el negocio prefirió Cloudflare) y HLS con un player propio (más control visual, pero hay que construir y mantener los controles).
- **Consecuencias:**
  - Costo estimado ≈ US$55/mes a la escala supuesta en ADR-008 (US$5 por cada 1.000 min almacenados + US$1 por cada 1.000 min entregados). Verificar al contratar.
  - El token y el manifest HLS se pueden ver en la pestaña Red mientras se reproduce: es inherente a cualquier streaming web sin DRM. Lo que lo hace inútil para compartir es el vencimiento corto y la restricción de origen. Si aparece piratería real, el siguiente paso es sumar reglas de acceso al token (por ejemplo, IP o país) o DRM.
  - Sin credenciales (desarrollo), el aula usa un reproductor simulado que emite los mismos eventos ([ADR-022](#adr-022)).
- **Pendiente:** subida directa desde el `/admin` (Direct Creator Uploads) y webhook de "video listo" para no depender del panel de Cloudflare.

<a id="adr-019"></a>
## ADR-019 · Google OAuth 2.0 propio, emitiendo la sesión nativa de Payload

- **Estado:** Aceptada (decisión del negocio: login con Google, 2026-11-10) · implementada.
- **Contexto:** Payload 3 no trae proveedores OAuth. Hay que sumar "Continuar con Google" sin romper el modelo de [ADR-002](#adr-002) (una sola sesión, la de Payload) ni el checkout como invitado ([ADR-010](#adr-010)).
- **Decisión:**
  - Flujo **Authorization Code + PKCE + state + nonce** en dos Route Handlers (`/api/auth/google` y `/api/auth/google/callback`). El ID token se verifica con las claves públicas de Google (`jose`): firma, emisor, audiencia, vencimiento y nonce.
  - Vinculación de cuentas (`features/auth/google.ts`):
    1. Busca por `googleSub`.
    2. Si no hay, busca por email, **solo si Google lo marca como verificado**, y lo vincula. Así, quien compró como invitado puede entrar con Google sin crear contraseña.
    3. Si no hay ninguno, crea un alumno registrado, sin cursos.
    4. Nunca pisa un email ya vinculado a otra cuenta de Google.
  - La sesión se emite con las mismas piezas que usa el login de Payload (`addSessionToUser`, `jwtSign`, `generatePayloadCookie`): la cookie, la revocación al cerrar sesión y `payload.auth()` funcionan igual para los dos métodos.
- **Alternativas descartadas:**
  - **Auth.js / Better Auth:** una segunda capa de sesión en paralelo a la de Payload (dos fuentes de verdad de "quién es el usuario").
  - **Plugins comunitarios** (`payload-oauth2`, `payload-authjs`): menos control sobre la vinculación por email y otra dependencia que seguir de cerca en cada actualización de Payload.
- **Consecuencias:**
  - ~150 líneas propias, que usan APIs exportadas por Payload 3.90. Al actualizar Payload hay que correr el test de punta a punta del login.
  - **Hallazgo:** no se define `serverURL` en `payload.config.ts`, porque Payload lo suma a su lista CSRF y descartaría la cookie en navegaciones que vienen de otro sitio (la vuelta de Google, los links de los emails). La protección CSRF queda a cargo de `SameSite=Lax` y del chequeo de origen de las Server Actions ([security.md](security.md)).
- **Configuración pendiente:** crear el cliente OAuth en Google Cloud Console, de tipo "Aplicación web", con la URI de redirección `<dominio>/api/auth/google/callback`. **El flujo real con Google todavía no se probó**: falta ese cliente.

<a id="adr-020"></a>
## ADR-020 · PDFs de solo lectura: render en el servidor con marca de agua

- **Estado:** Aceptada (requisito del negocio: "se leen en el sitio, nada se puede descargar", 2026-11-10) · implementada.
- **Contexto:** cualquier visor que reciba el PDF en el navegador (pdf.js, `<iframe>`, `<embed>`) permite rescatar el archivo desde la pestaña Red aunque se oculte el botón de descarga.
- **Decisión:**
  - Los PDFs viven en `lesson-resources`, colección de upload con **lectura solo para staff**. Ni la API REST ni la URL de archivo de Payload los entregan a un alumno (verificado: 403).
  - El aula pide **cada página como imagen WebP** a `GET /api/aula/pdf/:lessonId/:documentId/:page`. El servidor verifica la sesión, la inscripción y que el PDF pertenezca a esa lección; después renderiza la página con **pdf.js + @napi-rs/canvas** y le dibuja **el email del alumno y la fecha** como marca de agua en diagonal.
  - Respuesta `Cache-Control: private, no-store`, `Cross-Origin-Resource-Policy: same-origin`, y 403 si se abre como documento (`Sec-Fetch-Dest: document`).
  - El visor no tiene descarga, impresión, selección de texto ni menú contextual, y tiene una capa transparente sobre cada página.
- **Alternativas descartadas:**
  - **pdf.js en el navegador con el PDF servido por un endpoint autenticado:** más liviano, pero el archivo completo viaja al navegador.
  - **Pre-renderizar las páginas al subir el PDF:** más rápido al leer, pero la marca de agua por alumno se perdería o habría que guardar imágenes por alumno.
- **Consecuencias:**
  - ~150 ms de CPU por página. Aceptable a esta escala, con un caché en memoria de los bytes del PDF (no de las imágenes).
  - Una captura de pantalla sigue siendo posible, como en cualquier sitio, pero queda marcada con el email del alumno.
  - El texto no se puede buscar ni copiar (es el objetivo).
  - En Vercel hay que incluir `standard_fonts` y `cmaps` de pdf.js en el bundle (ya configurado en `next.config.mjs`) y confirmar que `@napi-rs/canvas` cargue en el runtime Linux en el primer deploy.

<a id="adr-021"></a>
## ADR-021 · Bloqueo de consola y atajos: solo disuasivo

- **Estado:** Aceptada · implementada (`components/academia/content-shield.tsx`, `.protected-content` en `globals.css`).
- **Contexto:** el negocio pidió que el usuario no pueda abrir la consola.
- **Realidad técnica:** **ningún sitio web puede impedirlo.** Las herramientas de desarrollo se abren desde el menú del navegador, existen extensiones que desactivan cualquier bloqueo, y en el celular ni siquiera aplica. La detección por tamaño de ventana tiene falsos positivos (paneles laterales de Chrome y Edge, zoom) que bloquearían a alumnos legítimos. La trampa con `debugger` congela la página y se desactiva con un clic.
- **Decisión:**
  1. **Disuasivos que no afectan a un alumno legítimo:** se bloquean el menú contextual, arrastrar, seleccionar, copiar, imprimir, guardar (Ctrl/Cmd+S), ver código fuente (Ctrl+U) y los atajos de DevTools (F12, Ctrl+Shift+I/J/C/K, Cmd+Opt+I/J/C/U).
  2. **Lo que de verdad protege:** desde la consola no hay nada útil para llevarse. Los videos tienen un token firmado que vence y solo funciona en nuestro dominio ([ADR-018](#adr-018)), los PDFs nunca llegan al navegador ([ADR-020](#adr-020)), el contenido de las lecciones no se expone por la API ([security.md](security.md)), y todo lo visible lleva la marca del alumno.
- **Alternativa disponible si el negocio insiste:** detectar DevTools por tamaño de ventana y ocultar el contenido mientras estén abiertas, aceptando los falsos positivos. No se implementó.

<a id="adr-022"></a>
## ADR-022 · Adaptadores de desarrollo bloqueados en producción

- **Estado:** Aceptada · implementada.
- **Contexto:** la preparación del entorno (cuentas de Mercado Pago, Cloudflare, Google y Resend) se hace después, pero el happy path se tiene que poder probar ya.
- **Decisión:** cada integración tiene un sustituto local que ejercita **el mismo código de negocio**:

  | Integración | Sustituto local | Dónde |
  |---|---|---|
  | Mercado Pago | Simulador de pasarela que llama al mismo `processProviderPayment` que usará el webhook | `/checkout/simulador/:orderId` (`PAYMENT_PROVIDER=dev`) |
  | Cloudflare Stream | Reproductor simulado que emite los mismos eventos de tiempo | `features/learning/components/dev-video-player.tsx` |
  | Resend | Bandeja local de emails | `.dev/outbox` y `/dev/correos` |
  | Google OAuth | Botón deshabilitado con aviso | `features/auth/components/google-button.tsx` |

- **Salvaguarda:** `lib/env.ts` **falla al arrancar en producción** si `PAYMENT_PROVIDER=dev` o si falta `RESEND_API_KEY` (verificado con `next start`). El reproductor simulado y `/dev/correos` responden solo fuera de producción.
- **Consecuencia:** un *preview* de Vercel corre con `NODE_ENV=production`, así que para probar ahí hacen falta las credenciales sandbox de Mercado Pago.

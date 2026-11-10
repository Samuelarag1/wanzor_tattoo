# Mejoras futuras

> Qué falta para lanzar, qué conviene sumar después y qué tiene que definir el negocio. Estado al 2026-11-10.

## 1. Para lanzar (MVP)

En orden sugerido. Los puntos 1 a 3 desbloquean todo lo demás.

| # | Mejora | Qué implica | Por qué |
|---|---|---|---|
| 1 | **Preparar el entorno** | Postgres gestionado (recomendado: Neon en São Paulo, `aws-sa-east-1`), Vercel Pro en la región `gru1`, cuentas de Mercado Pago, Cloudflare, Resend y Google Cloud. Cargar las variables por entorno. | El plan Hobby de Vercel no permite uso comercial. Región cercana a la base = latencia baja. |
| 2 | **Adaptador de Mercado Pago** | `lib/integrations/mercadopago`: crear la preferencia (Checkout Pro) con `external_reference = order.id`, `notification_url` y `back_urls`. Route Handler `POST /api/webhooks/mercadopago`: verificar `x-signature` (HMAC-SHA256 sobre `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, comparación en tiempo constante), consultar `GET /v1/payments/:id` y llamar a `processProviderPayment`. Conciliar al volver a `/checkout/resultado`. | El cumplimiento ya está hecho y probado. Falta solo la entrada real de pagos. **Nunca** confiar en la vuelta del navegador. |
| 3 | **Almacenamiento en R2** | Adaptador S3 de Payload: bucket **privado** para `lesson-resources` y bucket público (o CDN) para `media`. `readDocumentBytes` pasa a leer con `GetObject`. Subidas directas desde el navegador (límite de 4,5 MB de las funciones). | El disco de Vercel es efímero: hoy los archivos viven en `.uploads/`. |
| 4 | **Catálogo público desde la base** | `/`, `/academia` y `/academia/[slug]` leen `features/catalog` en lugar de `lib/mock/academia.ts`, con revalidación al publicar (hook `afterChange` de Payload). | Lo editado en `/admin` tiene que verse en el sitio. Después se puede borrar el mock. |
| 5 | **`/gestion` real** | Protegerlo para staff y conectar Resumen, Alumnos y Ventas a la base (consultas agregadas). Quitar la pestaña "Contenido": la edición vive en `/admin`. | Hoy es una demo sin autenticación con datos ficticios. |
| 6 | **Rate limiting** | Vercel Firewall en `/login`, `/recuperar-contrasena`, `/api/auth/google*`, `/checkout/*` y el webhook. | Evitar fuerza bruta, spam de emails y creación masiva de órdenes. |
| 7 | **Videos reales** | Configurar Cloudflare Stream y cargar los videos en `/admin → Videos`. Verificar en el primer deploy que el player firmado reproduzca desde el dominio. | El código está listo y sin probar contra la cuenta real. |
| 8 | **Google real** | Crear el cliente OAuth y probar el flujo completo, incluida la vinculación de un comprador invitado. | El código está listo y sin probar contra Google. |
| 9 | **Calidad continua** | Arreglar ESLint (`npm run lint` falla porque no está instalado) y sumar CI que corra `typecheck`, `lint`, `build` y `test:e2e` contra una base efímera. | Hoy la verificación es manual. |
| 10 | **Endurecimiento final** | `Disallow` de `/mi-academia`, `/checkout`, `/admin` y `/dev` en `robots.ts`. Sentry. Headers de seguridad (CSP con los dominios de Cloudflare). Backups y restore probados. Borrar las cuentas de prueba. | Checklist de lanzamiento. |
| 11 | **Páginas legales** | Términos, privacidad (Ley 25.326) y reembolsos, más el checkbox de aceptación en el checkout. | Bloquea el lanzamiento. |
| 12 | **Compras redundantes** | Bloquear la compra de un producto cuyos cursos ya tiene el alumno, y avisar cuando la Academia Completa incluye niveles que ya tiene. | Evitar cobros innecesarios. |

## 2. Después del lanzamiento

| Mejora | Detalle | Cuándo conviene |
|---|---|---|
| **Subida de videos desde `/admin`** | Direct Creator Uploads de Cloudflare (subida reanudable desde el navegador) y webhook `video.ready` para actualizar el estado. | Cuando el staff cargue contenido seguido |
| **Reintentos de emails y conciliación** | Jobs de Payload (cola en la misma base) ejecutados por Vercel Cron: reenviar emails fallidos y conciliar órdenes pendientes. | Si aparecen fallas recurrentes |
| **Reenviar el acceso desde el admin** | Acción "Reenviar email de acceso" en la orden o el alumno. | Primeros casos de soporte |
| **Más protección del video** | Reglas de acceso en el token (país, IP) o DRM, si aparece piratería. | Ante filtraciones reales |
| **Detección de DevTools** | Ocultar el contenido mientras las herramientas de desarrollo estén abiertas, aceptando falsos positivos (paneles laterales, zoom). Hoy no está implementada, a propósito. | Solo si el negocio lo pide aceptando ese costo |
| **Límite de sesiones o dispositivos** | Payload ya registra las sesiones por alumno: se puede limitar la cantidad de sesiones activas. | Si se detectan cuentas compartidas |
| **Certificados** | Colección `certificates` con un código público verificable y un PDF generado al completar el curso. | Si el negocio lo define |
| **Contenido gratuito** | Lección de muestra (`isFreePreview`) o registro abierto con curso gratuito. | Para captación |
| **Stripe** | Mismo cumplimiento, `provider = stripe`. Requiere una entidad legal habilitada fuera de Argentina. | Ventas internacionales |
| **Facturación (ARCA)** | Integración con un proveedor de facturación electrónica. | Según el volumen |
| **Ediciones de curso** | `course_editions` con inscripciones por edición. | Solo si los compradores viejos no deben ver el contenido nuevo |
| **Retención de datos** | Purga de órdenes pendientes vencidas y del progreso de cuentas borradas. | Con volumen |

## 3. Definiciones pendientes del negocio

| Tema | Impacto | Supuesto mientras tanto |
|---|---|---|
| **Precios** de los 3 niveles y de la Academia Completa | Se cargan en `/admin → Productos` (en centavos). **Bloquea el lanzamiento.** | Provisorios en el seed |
| **Moneda** (ARS, USD o ambas) | Mercado Pago Argentina cobra en ARS. Con precios en USD hay que definir la conversión. | ARS |
| **Términos, privacidad y reembolsos** | Páginas legales + checkbox en el checkout. **Bloquea el lanzamiento.** | — |
| **Vigencia del acceso** | `enrollments.expiresAt` (ya soportado) | De por vida |
| **Niveles correlativos** | Validación en el checkout | No |
| **Precio de upgrade a la Academia Completa** | Cálculo de precio en el checkout | Precio completo |
| **Cuotas y pagos en efectivo** | Configuración de la preferencia. El efectivo deja pagos pendientes durante días. | Medios por defecto de Mercado Pago |
| **Política de reembolso** | Hoy, un reembolso o contracargo revoca el acceso automáticamente | Así como está |
| **¿Un editor puede publicar?** | Control de acceso de los borradores | Sí |
| **Compartir cuentas** | Límite de sesiones | Sin límite |
| **Certificados y contenido gratuito** | Ver §2 | Fuera del MVP |

## 4. Contenido y copy (a cargo del cliente)

- **Copy real de cada nivel:** qué vas a conseguir, para quién es, qué incluye, cómo funciona y FAQ. Hoy es contenido de ejemplo; se edita en `/admin → Cursos`.
- **Temario real:** módulos y lecciones de cada nivel, videos grabados (o fecha estimada) y PDFs por lección.
- **Copy general del sitio,** que todavía habla de mentoría 1 a 1:
  - `lib/site.ts`: `description`, `keywords`, `seoFaqs`, `seoTopics`.
  - `components/structured-data.tsx`: el schema.org describe "Mentoría para tatuadores".
  - `/mi-historia` (`about-section`) y `/contacto` (`cta-section`, que dice "Reservá tu llamada").
  - Qué hacer con las secciones que quedaron fuera de la Home y no se borraron: `pain-points`, `seo-content`, `manifesto`, `testimonials` y `faq`.
- **Portafolio:** más fotos de tatuajes terminados para ampliar la galería.
- **Email de contacto:** el valor por defecto `Asesorías.wanzortatt@gmail.com` lleva tilde y así no es una dirección de Gmail válida. Hay que confirmarlo.

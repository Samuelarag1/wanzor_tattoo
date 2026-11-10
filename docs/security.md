# Seguridad

> Cada medida se marca como **MVP** (imprescindible para lanzar) o **Posterior** (se suma cuando lo justifique el uso o el riesgo observado).

## Actualización 2026-11-10: qué quedó implementado y verificado

Verificado con un test de punta a punta (Playwright) con la sesión de un alumno real:

| Control | Resultado |
|---|---|
| Sin sesión, `/mi-academia/**` redirige a `/login?next=…` (proxy) y cada página vuelve a exigir la sesión (`requireStudent`) | ✅ |
| Lección de un curso no comprado → redirige a la vista bloqueada | ✅ |
| `GET /api/lessons` como alumno **no** devuelve `body`, `summary`, `video` ni `documents` (acceso por campo solo staff) | ✅ |
| `GET /api/lesson-resources` y `/api/lesson-resources/file/<pdf>` como alumno → 403 | ✅ |
| Página de PDF de una lección ajena → 404 · sin sesión → 401 · abierta como documento → 403 | ✅ |
| `GET /api/orders` y `POST /api/enrollments` como alumno → 403 | ✅ |
| Login fallido: mismo mensaje exista o no la cuenta · bloqueo a los 5 intentos durante 15 min | ✅ |
| Recuperar contraseña: misma respuesta exista o no el email | ✅ |
| El precio y los cursos de la orden salen de la base, nunca del formulario | ✅ |
| Cumplimiento idempotente y transaccional; únicos en `payments(provider, provider_payment_id)`, `enrollments(student, course)` y `lesson_progress(student, lesson)` | ✅ |
| El simulador de pagos y la falta de Resend hacen fallar el arranque en producción | ✅ |

**Sobre "no poder abrir la consola":** ningún sitio web puede impedirlo. Se bloquean los atajos, el menú contextual, copiar, imprimir y guardar como **disuasivos**. La protección real es que no haya nada aprovechable que extraer: tokens de video firmados de vida corta, PDFs que nunca salen del servidor y marca de agua con el email del alumno ([ADR-021](architecture-decisions.md#adr-021)).

**CSRF:** la cookie de sesión es `HttpOnly` y `SameSite=Lax`, y no viaja en POST desde otro sitio. Las Server Actions de Next verifican el origen. El beacon de progreso rechaza `Sec-Fetch-Site` distinto de `same-origin`. No se usa la lista CSRF de Payload (ver el hallazgo de la §5).

**Pendiente para el lanzamiento (además de la §7):** rate limiting de login, recuperar contraseña y checkout (Vercel Firewall), webhook de Mercado Pago con verificación de firma, R2 privado para los PDFs y `Disallow` de rutas privadas en `robots.ts`.

## 1. Qué protegemos y de quién

| Activo | Por qué importa |
|---|---|
| **Contenido pago** (videos y PDFs) | Es el producto. Si se filtra, se pierde valor de venta. |
| **Correlación pago ↔ acceso** | Errores acá significan acceso gratis o clientes que pagaron y no pueden entrar. |
| **Datos personales** (email, nombre, historial de compras) | Obligación legal (Ley 25.326 de Protección de Datos Personales) y confianza. |
| **Cuentas de staff** | Con una cuenta admin se controla todo: contenido, accesos y datos. |
| **Secretos** (tokens de Mercado Pago y Mux, `PAYLOAD_SECRET`, base de datos) | Con ellos se pueden falsificar sesiones, tokens de video o leer toda la base. |

| Amenaza | Ejemplo |
|---|---|
| Visitante curioso | Prueba URLs de lecciones, la API `/api/lessons` o copia un `playback_id` del HTML. |
| Alumno que comparte | Pasa su usuario, comparte un link de video o descarga PDFs y los reparte. |
| Atacante oportunista | Falsifica un webhook "pago aprobado", fuerza contraseñas o busca el `/admin` sin usuarios. |
| Bot | Llena el checkout de órdenes falsas o abusa de "recuperar contraseña" para mandar spam. |

## 2. Matriz de permisos

| Acción | Visitante | Registrado sin inscripción | Inscripto en el curso X | Editor | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Ver catálogo, precios y temario (títulos) | ✔ | ✔ | ✔ | ✔ | ✔ |
| Ver una lección de muestra (si existe, N6) | ✔ | ✔ | ✔ | ✔ | ✔ |
| Comprar | ✔ | ✔ | ✔ | — | — |
| Reproducir video o descargar PDF del curso X | ✘ | ✘ | ✔ | ✔ | ✔ |
| Reproducir video del curso Y (no inscripto) | ✘ | ✘ | ✘ | ✔ | ✔ |
| Registrar progreso propio en X | ✘ | ✘ | ✔ | — | — |
| Ver y editar su perfil, ver sus compras | ✘ | ✔ | ✔ | — | — |
| Crear y editar contenido en `/admin` | ✘ | ✘ | ✘ | ✔ | ✔ |
| Publicar contenido | ✘ | ✘ | ✘ | ✔ (N14) | ✔ |
| Ver alumnos, órdenes y pagos | ✘ | ✘ | ✘ | ✘ | ✔ |
| Otorgar o revocar acceso manualmente | ✘ | ✘ | ✘ | ✘ | ✔ |
| Gestionar staff | ✘ | ✘ | ✘ | ✘ | ✔ |
| Ver métricas en `/gestion` | ✘ | ✘ | ✘ | ✘ | ✔ |

Esta matriz se implementa en dos lugares coherentes entre sí: el **control de acceso de las colecciones** (protege `/admin` y la API REST) y las **funciones de `features/auth` y `features/enrollment`** (protegen páginas, actions y handlers). Hay tests que recorren la matriz completa ([implementation-roadmap.md, Etapa 7](implementation-roadmap.md#etapa-7--inscripciones-y-acceso-a-cursos)).

## 3. Medidas por área

### 3.1 Rutas privadas

| Medida | Cuándo |
|---|---|
| `proxy.ts` redirige a `/login?next=…` si no hay cookie en `/mi-academia/**` y `/gestion/**`. **Es solo UX**: se puede eludir (CVE-2025-29927), así que nunca es la única barrera. | MVP |
| El `layout.tsx` de cada zona privada llama a `requireStudent()` o `requireStaff()`, que **validan el JWT** con Payload. Además, cada página y action vuelve a verificar: los layouts no se re-ejecutan en toda navegación. | MVP |
| Las rutas privadas son **dinámicas** (sin `generateStaticParams` ni caché compartida). | MVP |
| El parámetro `next` del login solo acepta rutas internas (empiezan con `/` y no con `//`), contra *open redirect*. | MVP |
| `robots.txt` excluye `/mi-academia`, `/gestion`, `/admin`, `/checkout` y `/api`, y las páginas privadas llevan `noindex` (ya lo tienen). | MVP |

### 3.2 Permisos de acceso a cursos

| Medida | Cuándo |
|---|---|
| **Una sola función decide:** `canAccessCourse(student, courseId)` → inscripción `active` y vigente. La usan la página de la lección, el beacon de progreso, la descarga de PDFs y la action de completar. | MVP |
| El `courseId` **se deriva de la lección en el servidor**, nunca se toma del cliente. Un alumno de Principiante que manda el `lessonId` de una lección de Profesional recibe 403. | MVP |
| El control de acceso de `lessons`, `modules`, `lesson_resources` y `video_assets` en Payload replica la regla (para la API REST y el admin). | MVP |
| Tests automáticos de la matriz: sin sesión, sin inscripción, inscripto, revocado, vencido, staff. | MVP |

### 3.3 Protección de los videos

El detalle está en [business-flows.md §3.3](business-flows.md#cómo-se-evita-que-alguien-sin-autorización-acceda-a-los-videos).

| Medida | Cuándo |
|---|---|
| Assets solo con política `signed`. Nunca `public`. | MVP |
| JWT de reproducción firmado en el servidor por request, después de verificar la inscripción. Vida corta. | MVP |
| *Signing key* de Mux solo en el servidor (`server-only`). Rotación documentada. | MVP |
| `playback_id` oculto en la API REST (acceso por campo en `video_assets`) y ausente de las páginas públicas. | MVP |
| Restricción de reproducción por dominio (referrer `wanzortatt.com`). | MVP |
| Marca de agua dinámica con el email del alumno sobre el player. | Posterior |
| Límite de sesiones o dispositivos concurrentes. | Posterior (N11) |
| DRM de Mux (Widevine/FairPlay). | Posterior, solo si se detecta piratería |

### 3.4 Accesos no autorizados (API, IDOR, admin)

| Medida | Cuándo |
|---|---|
| Revisión del control de acceso de **cada** colección: la API REST `/api/*` de Payload es pública por diseño (la usa el admin) y expone todo lo que el access control permita. | MVP |
| `students`: cada alumno solo lee y edita su documento, y **no** puede cambiar campos sensibles (`email` sin re-verificar, `activated_at`). Acceso por campo. | MVP |
| `orders`, `payments`, `enrollments`, `webhook_events`: lectura solo para admins. El alumno ve sus compras a través de un servicio que filtra por su ID. | MVP |
| **Primer admin creado por seed, no por la pantalla de Payload.** Con la base vacía, `/admin` ofrece crear el primer usuario a quien llegue primero. Nunca se despliega a un entorno público con `users` vacía. | MVP |
| Payload: `maxLoginAttempts` y `lockTime` en `users` y `students`. | MVP |
| Contraseñas: largo mínimo de 10 caracteres para alumnos y de 14 para staff. | MVP |
| 2FA para staff (plugin o proveedor externo). | Posterior |
| Desactivar GraphQL explícitamente si no se usa (hoy no hay ruta montada). | MVP |

### 3.5 Validación de pagos con webhooks

| Medida | Cuándo |
|---|---|
| Verificar `x-signature`: HMAC-SHA256 del manifest `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` con el secreto del webhook, comparando en **tiempo constante** (`crypto.timingSafeEqual`). Si no coincide: 401 y se registra. | MVP |
| **Nunca usar el cuerpo del webhook como verdad.** Siempre se consulta `GET /v1/payments/:id` con nuestro Access Token. | MVP |
| Validar que `external_reference` exista, y que el monto y la moneda del pago coincidan con la orden. | MVP |
| Responder 2xx solo después de persistir. Ante un error, 5xx para que Mercado Pago reintente. | MVP |
| Registrar todo en `webhook_events` (auditoría). | MVP |
| Rechazar notificaciones con `ts` demasiado viejo (anti-replay). | Posterior |
| Cron de conciliación de órdenes pendientes. | Posterior |

### 3.6 Duplicación de pagos e inscripciones

| Medida | Cuándo |
|---|---|
| UQ `payments(provider, provider_payment_id)`: un webhook repetido no duplica pagos. | MVP |
| UQ `enrollments(student_id, course_id)`: imposible duplicar inscripciones. | MVP |
| `UPDATE orders … WHERE status <> 'paid'` dentro de una transacción: un solo procesamiento "gana" el cumplimiento. | MVP |
| UQ `students(email)` normalizado: no hay cuentas duplicadas por mayúsculas o espacios. | MVP |
| El checkout bloquea la compra si el alumno ya tiene todos los cursos del producto. | MVP |
| Un segundo pago aprobado para la misma orden la deja en `needs_review` y avisa al admin. | MVP |
| Una orden `pending` reutiliza su preferencia si se vuelve a intentar dentro de una ventana corta (evita órdenes basura). | Posterior |

### 3.7 Validación de entradas

| Medida | Cuándo |
|---|---|
| Esquemas zod en todas las Server Actions y Route Handlers, compartidos con los formularios del cliente (`react-hook-form` + `zodResolver`, ya instalados). | MVP |
| Validaciones de campo en las colecciones de Payload (slugs con regex, emails, longitudes) para lo que entra por `/admin`. | MVP |
| Texto enriquecido: se renderiza con el serializador de Lexical de Payload. Nunca HTML crudo con `dangerouslySetInnerHTML`. | MVP |
| Uploads: lista blanca de MIME types (imágenes en `media`, PDF en `lesson_resources`) y tamaño máximo. | MVP |
| Rate limiting en login, recuperación de contraseña, checkout y `/api/progress` (reglas de Vercel Firewall). | MVP |
| CAPTCHA o *bot protection* en el checkout si aparecen órdenes basura. | Posterior |

### 3.8 Secretos y variables de entorno

| Variable | Pública | Notas |
|---|:-:|---|
| `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_*` de redes y contacto | Sí | Nada sensible |
| `DATABASE_URI` | No | Usuario de la app sin permisos de superusuario |
| `PAYLOAD_SECRET` | No | Firma los JWT de sesión. Si se rota, se invalidan todas las sesiones. |
| `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` | No | Juegos distintos para prueba y producción |
| `MP_PUBLIC_KEY` | Sí (si se usa en el cliente) | Con Checkout Pro no hace falta en el cliente |
| `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, `MUX_WEBHOOK_SECRET` | No | Token con permisos solo de Video |
| `MUX_SIGNING_KEY_ID`, `MUX_SIGNING_PRIVATE_KEY` | No | Clave privada en base64 |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT` | No | Token limitado al bucket |
| `RESEND_API_KEY` | No | Con permiso solo de envío |
| `SENTRY_DSN` | Sí (el DSN es público por diseño) | |
| `CRON_SECRET` | No | Posterior |

| Medida | Cuándo |
|---|---|
| Agregar `.env` (no solo `.env*.local`) a `.gitignore` **antes** de crear cualquier credencial. | MVP |
| `lib/env.ts` valida con zod al arrancar y falla con un mensaje claro si falta algo (hoy `PAYLOAD_SECRET` cae a `""`). | MVP |
| Los módulos que leen secretos importan `server-only`. | MVP |
| Variables cargadas en Vercel por entorno (Development, Preview, Production). Las de producción, solo en Production. | MVP |
| Secret scanning de GitHub activado. | MVP |
| Rotación periódica documentada. | Posterior |

### 3.9 Autorización siempre en el servidor

- **Patrón Data Access Layer:** toda lectura de contenido protegido pasa por funciones de `features/*` que reciben al usuario y verifican el permiso. Ninguna página consulta Payload "a mano" para contenido privado. **MVP**
- **Cada Server Action re-verifica** la sesión y el permiso, aunque la página que la muestra ya lo haya hecho: las actions son endpoints públicos que cualquiera puede invocar. **MVP**
- **Nada que venga del cliente define permisos ni montos:** `studentId`, `courseId`, `price` y `role` se derivan en el servidor. **MVP**

### 3.10 No exponer información sensible al cliente

| Medida | Cuándo |
|---|---|
| A los Client Components se les pasan DTOs mínimos, porque **todo lo que se pasa como prop termina en el HTML** (payload RSC). | MVP |
| Consultas con `select` explícito y `depth: 0` (por defecto Payload trae relaciones hasta profundidad 2). | MVP |
| Errores genéricos al usuario y detalle solo en logs y Sentry. | MVP |
| Sin PII en URLs: el checkout real usa `POST` (hoy la demo manda el email por `GET`). La página de resultado muestra solo el estado. | MVP |
| `raw` de `payments` saneado. Nunca se loguean tokens ni headers de autorización. | MVP |
| Headers: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (compatible con la restricción por referrer de Mux) y `frame-ancestors 'self'`. | MVP |
| Content-Security-Policy estricta (requiere ajustar dominios de Mux y Mercado Pago y probarla con el admin de Payload). | Posterior |

## 4. Riesgos propios de Payload

| Riesgo | Detalle | Medida |
|---|---|---|
| **La Local API ignora el access control por defecto** | `payload.find(...)` corre con `overrideAccess: true` salvo que se indique lo contrario. Un descuido devuelve contenido protegido a cualquiera. | Las lecturas protegidas solo se hacen desde funciones de `features/*` que verifican antes. Donde corresponda, `overrideAccess: false` + `user`. Revisión de código y tests. |
| **La API REST está expuesta** | `/api/lessons`, `/api/students`… responden según el access control. | Access control por colección y por campo, con tests que llaman a la API sin sesión y con sesión de alumno. |
| **Temario público frente a lecciones protegidas** | El detalle de un curso muestra títulos de lecciones que el visitante no puede leer por API. | `getPublicCurriculum()` consulta con `select` de campos seguros (título, tipo, duración) y nunca devuelve `body` ni video. |
| **Primer usuario** | Con `users` vacía, `/admin` permite crear el primer admin. | Crearlo por seed antes del primer deploy público. |
| **Uploads públicos** | Hoy `media` es de lectura pública y admite PDFs. | Separar `media` (imágenes públicas) de `lesson_resources` (privados en R2). |
| **`depth` alto por defecto** | Puede traer documentos relacionados que no deberían salir. | `depth: 0` + DTOs. |

## 5. Hallazgos actuales del repositorio

| Hallazgo | Riesgo | Acción | Estado (2026-11-10) |
|---|---|---|---|
| `.gitignore` no ignora `.env` | Commitear secretos | Etapa 1 | ✅ Resuelto |
| `ignoreBuildErrors: true` | Errores de tipos en producción | Etapa 1 | ✅ Eliminado, el build tipa en limpio |
| `/gestion` y `/mi-academia` sin auth (demo) | Exposición al conectar datos reales | Etapas 3, 7 y 11 | ✅ `/mi-academia` protegido · ⏳ `/gestion` sigue siendo demo |
| `media` público con PDFs | Fuga de material pago | Etapa 5 | ✅ `media` solo imágenes; PDFs en `lesson-resources` (solo staff) |
| Checkout por `GET` con email en la URL | PII en logs | Etapa 9 | ✅ Server Action (POST) |
| `robots.ts` permite todo | Indexación de rutas privadas | Etapa 3 | ⏳ Las páginas privadas tienen `noindex`; falta `Disallow` en `robots.ts` |
| `PAYLOAD_SECRET` con fallback `""` | Sesiones firmables por cualquiera | Etapa 1 (`lib/env.ts`) | ✅ Falla al arrancar si falta o tiene menos de 32 caracteres |
| `serverURL` en Payload activa la lista CSRF | La sesión se pierde al volver de Google o desde un email | — | ✅ Detectado en las pruebas y corregido ([ADR-019](architecture-decisions.md#adr-019)) |

## 6. Datos personales y cumplimiento

- **Minimización:** solo se piden nombre y email. Los datos de pago los procesa Mercado Pago. **MVP**
- **Política de privacidad y términos** visibles y aceptados en el checkout (Ley 25.326) **[A definir, N12, bloqueante]**. **MVP**
- **Borrado a pedido:** proceso manual del admin (anonimizar al alumno conservando los registros contables de órdenes y pagos). **MVP**
- **Backups:** *point-in-time restore* de Neon (verificar retención según el plan) y una prueba de restauración antes del lanzamiento. **MVP**
- Consultar con asesoría legal las obligaciones de registro de bases de datos ante la AAIP. **[A definir]**

## 7. Checklist antes del lanzamiento

- [ ] `.env` en `.gitignore` y secret scanning activo
- [ ] `ignoreBuildErrors` en `false`. El build y el typecheck pasan.
- [ ] `lib/env.ts` valida todas las variables de producción
- [ ] Primer admin creado por seed. `/admin` no ofrece "crear primer usuario".
- [ ] Tests de la matriz de permisos en verde (páginas, actions, API REST)
- [ ] `curl` sin token a `stream.mux.com/<playback_id>.m3u8` → 403
- [ ] Un PDF privado sin sesión → 401 o 403
- [ ] Webhook con firma inválida → 401. Webhook repetido → sin duplicados.
- [ ] Compra en sandbox: aprobada, rechazada, pendiente (efectivo) y reembolsada
- [ ] Rate limits configurados en Vercel Firewall
- [ ] Headers de seguridad presentes
- [ ] Sentry recibiendo errores. Alerta ante errores en `/api/webhooks/*`.
- [ ] Backups verificados con una restauración de prueba
- [ ] Términos, privacidad y política de reembolsos publicados
- [ ] Credenciales de producción de Mercado Pago y Mux solo en el entorno Production

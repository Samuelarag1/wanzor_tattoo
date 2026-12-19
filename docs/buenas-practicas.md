# Buenas prácticas implementadas

> Qué se hizo, dónde está y por qué. Cada punto de seguridad marcado con ✔ está cubierto por `npm run test:e2e` o `npm run test:seguridad`.

## 1. Seguridad

### Autorización siempre en el servidor

- **Cada página privada exige la sesión** con `requireStudent()` (`features/auth/session.ts`). `proxy.ts` solo redirige más rápido; no es un control de seguridad (ver CVE-2025-29927). El layout del aula tampoco protege nada, porque no se vuelve a ejecutar al navegar entre páginas. ✔
- **Una sola regla de acceso al contenido:** `features/enrollment/access.ts` (inscripción activa y no vencida). La usan las páginas del aula, el beacon de progreso, el visor de PDF y la firma de tokens de video. ✔
- **La API REST de Payload no expone contenido protegido:**
  - El cuerpo, la descripción, el video y los PDFs de las lecciones tienen lectura por campo solo para staff.
  - Órdenes, pagos, PDFs y videos tienen lectura solo para staff.
  - Un alumno no puede crearse inscripciones ni escribir progreso. ✔
- **Local API con cuidado:** la Local API de Payload ignora el control de acceso por defecto. Por eso cada consulta hecha en nombre de un alumno pasa antes por la regla de inscripción, y las consultas públicas usan `overrideAccess: false` o `select` explícito.
- **El `/admin` es solo para el staff:** `admin.user = users` y `access.admin` en las dos colecciones con auth. Un alumno logueado termina en `/admin/unauthorized`.
- **`admin.readOnly` no es seguridad:** solo deshabilita el campo en pantalla; la API REST lo sigue aceptando. Los campos que escribe el servidor llevan `access: serverFieldOnly`. ✔
- **Email y contraseña de un alumno** solo los cambia un admin. Si el alumno pudiera cambiar su email sin verificarlo, se quedaría con las compras de otra persona; si pudiera un editor, entraría como cualquier alumno. ✔
- **DTOs mínimos hacia el cliente:** todo lo que recibe un Client Component termina en el HTML, así que solo se pasan campos necesarios, nunca documentos crudos de Payload.

### Contenido protegido

- **Video:** URLs firmadas de Cloudflare Stream. El token se firma localmente con RS256, solo después de verificar la inscripción, vence en `max(2 h, 3 × duración)`, lleva `downloadable: false` y el video tiene `allowedOrigins` limitado a nuestro dominio.
- **PDF:** el archivo **nunca sale del servidor**. Se renderiza página por página como WebP con el email del alumno y la fecha como marca de agua, con `Cache-Control: private, no-store` y `Cross-Origin-Resource-Policy: same-origin`. Además:
  - Responde 403 si la imagen se abre como documento.
  - Responde 404 si el PDF no pertenece a la lección pedida.
  - La URL original de Payload devuelve 403. ✔
- **Uploads fuera de `/public`:** los archivos viven en `.uploads/`, ignorado por git, y se sirven solo a través de Payload o del visor.
- **Disuasivos honestos:** se bloquean el menú contextual, copiar, imprimir, guardar y los atajos de DevTools, sin afectar a un alumno legítimo. La documentación aclara que la consola no se puede impedir y que la protección real es la de los puntos anteriores.

### Autenticación

- **Sesión de Payload:** cookie `HttpOnly`, `SameSite=Lax` y `Secure` en producción. La sesión queda registrada en la base y se revoca al cerrar sesión. ✔
- **Contra la enumeración de cuentas:**
  - El login fallido muestra el mismo mensaje exista o no la cuenta.
  - "Recuperar contraseña" responde siempre lo mismo.
  - La página de resultado enmascara el email. ✔
- **Fuerza bruta:** bloqueo de 15 minutos a los 5 intentos fallidos (alumnos y staff).
- **Tokens de activación y recuperación:** de un solo uso y vencen en 48 h.
- **Google OAuth:**
  - Authorization Code con **PKCE**, **state** (anti-CSRF) y **nonce** (anti-replay), guardados en una cookie `HttpOnly` de 10 minutos con `path` acotado.
  - El ID token se verifica (firma con las claves públicas de Google, emisor, audiencia, vencimiento y nonce).
  - Solo se vincula por email si Google lo marca como **verificado**, y nunca se pisa una vinculación existente.
- **Redirecciones seguras:** `safeNextPath()` acepta solo rutas internas (también rechaza tabs y saltos de línea, que el navegador descarta: `/<tab>/otro.com`), así que `?next=` no sirve para mandar a otro dominio.
- **CSRF:** `SameSite=Lax` evita que la cookie viaje en un POST desde otro sitio. Las Server Actions de Next verifican el origen, y el beacon de progreso exige `Sec-Fetch-Site: same-origin`. **No se usa `serverURL` de Payload:** su lista CSRF descartaba la sesión en la vuelta de Google y en los links de los emails. Lo detectó el test de punta a punta.

### Configuración y secretos

- **Variables validadas con zod** (`lib/env.ts`). `PAYLOAD_SECRET` exige al menos 32 caracteres: antes tenía un fallback a `""`.
- **Producción a prueba de errores:** no arranca con el simulador de pagos ni sin Resend. Los sustitutos de desarrollo responden solo fuera de producción. Verificado con `next start`.
- **`.env` y `.env.*` ignorados por git;** solo se versiona `.env.example`, sin secretos.
- **`server-only`** en todo módulo con secretos o acceso a la base: importarlo desde el navegador rompe el build.
- **Headers** en `next.config.mjs`: `frame-ancestors 'self'`, `nosniff`, HSTS y `Referrer-Policy`. ✔
- **Analytics sin datos sensibles:** `components/site-analytics.tsx` quita de la URL el token de activación, el email y la orden.
- **El seed solo corre contra una base local:** `SEED_RESET` borra alumnos y órdenes.
- **Superficie mínima:** GraphQL de Payload deshabilitado, telemetría apagada.

## 2. Integridad de los datos

| Práctica | Dónde |
|---|---|
| **IDs UUID**: no se pueden enumerar | `payload.config.ts` (`idType: 'uuid'`) |
| **Dinero en centavos (enteros)**: sin errores de redondeo | `products.priceCents`, `orders.amountCents`, `payments.amountCents` |
| **Snapshot de la compra**: lo vendido no cambia si se edita el producto | `orders.snapshot` |
| **Restricciones únicas en la base**, no solo en el código | `payments(provider, providerPaymentId)`, `enrollments(student, course)`, `lesson_progress(student, lesson)`, `lessons(course, slug)`, `students.email`, `students.googleSub` |
| **Cumplimiento idempotente y transaccional**: corre en una transacción con un lock por comprador y deriva el estado de todos los pagos. Reintentos, duplicados y avisos desordenados dan el mismo resultado; un error deshace todo. | `features/checkout/fulfillment.ts` |
| **Montos verificados**: si el pago no coincide con la orden, queda "requiere revisión" sin dar acceso | `processProviderPayment` |
| **El email nunca rompe una venta**: se envía después del commit, una sola vez por orden (reserva atómica de `accessEmailSentAt`) | `fulfillment.ts` |
| **El precio viene de la base**, nunca del formulario | `createCheckoutAction` |
| **Archivar en vez de borrar**: el progreso histórico no se pierde | `archivedAt` en cursos y lecciones |
| **Borradores y versiones**: el staff edita sin afectar a los alumnos | `versions.drafts` en cursos y lecciones |
| **Esquema solo por migraciones** versionadas, también en desarrollo | `push: false`, `migrations/` |
| **Datos normalizados**: emails en minúsculas y slugs en kebab-case antes de validar la unicidad | `collections/hooks/normalize.ts` |
| **Copias para consultas frecuentes**: la lección guarda su curso (hook) para filtrar por un solo índice | `collections/Lessons.ts` |

## 3. Organización del código

- **Por dominio:** `features/auth`, `catalog`, `checkout`, `enrollment`, `learning` y `notifications`. Cada caso de uso es una función; no hay capas genéricas (repositorios, *use cases*, inyección de dependencias) que dupliquen lo que ya hace la Local API.
- **Integraciones aisladas:** `lib/integrations/*` son clientes finos, sin Payload ni reglas de negocio. Cambiar de proveedor toca un módulo.
- **Cada pieza de Next en su rol:** Server Components para leer y autorizar; Server Actions para las mutaciones de nuestra UI (validar → autorizar → servicio → redirigir); Route Handlers solo para lo que necesita una URL (OAuth, `sendBeacon`, imágenes).
- **zod en cada límite de confianza:** formularios, cuerpos y parámetros de los Route Handlers, y variables de entorno.
- **Servicios testeables:** reciben el id del usuario como argumento y no leen cookies.
- **Sin barrel files** (`index.ts` que re-exporta todo): no mezclan cliente y servidor ni complican el tree-shaking.
- **Convenciones:**
  - Identificadores y slugs de colecciones en inglés; rutas, copy, etiquetas del admin, comentarios y docs en español.
  - Archivos en kebab-case (las colecciones de Payload, en PascalCase).
  - Named exports.
- **Tipos generados** por Payload (`payload-types.ts`, versionado) y TypeScript `strict`, sin `ignoreBuildErrors`.
- **Sustitutos de desarrollo** que ejecutan el mismo código de negocio que la integración real, en lugar de mocks que se saltean la lógica.

## 4. Experiencia de usuario

- **Formularios que no pierden datos:** React 19 resetea los campos no controlados después de cada acción, así que el email y el nombre son controlados y se conservan tras un error.
- **Estados de carga y errores claros** con `useActionState` ("Ingresando…", "Preparando el pago…") y mensajes en español, sin detalles técnicos.
- **Respuesta inmediata:** el botón "Completada" usa `useOptimistic`. Al completarse sola una lección, el temario y el porcentaje se refrescan sin recargar.
- **El progreso no se pierde:** se envía cada 15 s, al pausar, al terminar y al salir de la página (`sendBeacon`), y el video retoma desde la última posición.
- **Accesibilidad básica:** `aria-label` en los botones de ícono, `aria-current` en el temario, `role="alert"` en los errores y textos alternativos en las páginas del PDF.
- **Panel de administración en español** y agrupado (Contenido, Alumnos y ventas, Administración), con descripciones de ayuda en cada campo.

## 5. Verificación

| Qué | Cómo |
|---|---|
| Tipos | `npm run typecheck` (strict). El build también falla con errores de tipos. |
| Build de producción | `npm run build`. Verifica que las rutas propias convivan con las de Payload. |
| Happy path + controles de acceso indebido | `npm run test:e2e` (25 verificaciones) |
| Flujo de pagos (duplicados, reembolsos, desorden, concurrencia) | `npm run test:pagos` (17 verificaciones) |
| Permisos por rol, API REST, redirecciones y headers | `npm run test:seguridad` (17 verificaciones) |
| Pantallas | Capturas del recorrido en `.dev/e2e/` |
| Arranque seguro en producción | `next start` sin Resend o con el simulador → no arranca |

## 6. Lecciones aprendidas

- **`serverURL` en Payload:** activa una lista CSRF que descarta la cookie en navegaciones que vienen de otro sitio (OAuth, links de email). Se dejó sin definir.
- **React 19 resetea los formularios** después de cada Server Action: los campos que el usuario no debe reescribir tienen que ser controlados.
- **`payload run`** termina el proceso apenas se resuelve el import: los scripts necesitan top-level `await`.
- **pdf.js** exige rutas con `/` final (también en Windows) y se libera con `loadingTask.destroy()`.
- **Next.js 16** regenera `next-env.d.ts` en cada `dev`/`build` (por eso está en `.gitignore`) y crea `AGENTS.md` y `CLAUDE.md` (versionados).

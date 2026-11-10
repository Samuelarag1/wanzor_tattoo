# Cómo simular el happy path

> Todo el recorrido del alumno funciona en local **sin cuentas externas**: Mercado Pago, Cloudflare, Resend y Google se reemplazan por sustitutos de desarrollo que ejercitan el mismo código de negocio (§5).

## 1. Requisitos

- Node.js 24 y npm.
- Docker (para Postgres).
- Para el script automatizado: Chromium de Playwright (`npx playwright install chromium`, una sola vez).

## 2. Preparar el entorno

```bash
cp .env.example .env.local     # completar PAYLOAD_SECRET (32+ caracteres aleatorios)
docker compose up -d           # Postgres 17 en localhost:5434
npm install
npm run db:migrate             # aplica migrations/
npm run db:seed                # carga cursos, lecciones, PDFs de muestra, productos y cuentas de prueba
npm run dev                    # http://localhost:3000
```

Para generar el secreto: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

Para volver al estado inicial (borra alumnos, órdenes y progreso, y recarga el contenido): `SEED_RESET=1 npm run db:seed`.

### Qué carga el seed

| Dato | Detalle |
|---|---|
| Cursos | Principiante, Intermedio y Profesional (publicados), con portada y copy de venta |
| Temario | 6 módulos y 13 lecciones de video y PDF |
| PDFs | Uno de muestra (3 páginas) por cada lección de tipo PDF |
| Productos | Los 3 niveles y la Academia Completa, con **precios provisorios** (ARS 1.000 / 1.500 / 2.000 / 3.500) |
| Admin | `admin@wanzor.local` / `wanzor-admin-dev` → `/admin` |
| Alumna | `lucia@ejemplo.com` / `demo1234` → con Principiante y 2 lecciones vistas |

## 3. Recorrido manual

| # | Dónde | Qué hacer | Qué se espera |
|---|---|---|---|
| 1 | `/mi-academia` | Entrar sin sesión | Redirige a `/login?next=/mi-academia` |
| 2 | `/checkout/principiante` | Completar nombre y un **email nuevo** → *Pagar con Mercado Pago* | Se crea la orden y se abre el **simulador de pasarela** |
| 3 | `/checkout/simulador/:orden` | *Aprobar pago* | `/checkout/resultado`: "¡Pago aprobado!", con el email enmascarado |
| 4 | `/dev/correos` | Abrir el email "Tu acceso a la Academia" → *Crear mi contraseña* | Lleva a `/activar-cuenta?token=…` |
| 5 | `/activar-cuenta` | Definir la contraseña (2 veces) | Sesión abierta en `/mi-academia`, con el aviso de bienvenida y "1 de 3 niveles activos" |
| 6 | Panel → *Empezar* | Abrir la primera lección y darle play. Tocar `1x` hasta `32x`. | El tiempo avanza, se envía el progreso cada 15 s y al llegar al 90 % el botón pasa a **Completada** y el temario se actualiza |
| 7 | Lección "Checklist de higiene" | Leer el PDF | Páginas como imagen con tu email y la fecha en diagonal; sin descarga ni selección de texto |
| 8 | Cualquier lección | Clic derecho, Ctrl+C, Ctrl+P, F12, Ctrl+U | No pasa nada (disuasivos activos) |
| 9 | `/mi-academia/intermedio` | Entrar a un nivel no comprado | Vista bloqueada con "Desbloquear" |
| 10 | Header → cerrar sesión | Volver a entrar con email y contraseña | El progreso sigue ahí |
| 11 | `/checkout/intermedio` | Comprar estando logueado | El email queda bloqueado; al aprobar, el panel muestra "2 de 3 niveles activos" |
| 12 | `/admin` | Entrar como admin | Panel en español: Contenido, Alumnos y ventas, Administración. Se ve la orden, el pago, el alumno y las inscripciones creadas. |

**Casos alternativos para probar:**

- *Rechazar pago* en el simulador: la orden queda rechazada, hay un botón para intentar de nuevo y no se crea nada.
- Contraseña incorrecta: mensaje genérico y **el email no se borra**. A los 5 intentos, bloqueo de 15 minutos.
- `/recuperar-contrasena`: llega un link nuevo a `/dev/correos`. La respuesta es la misma aunque el email no exista.
- Abrir la URL de una página de PDF en una pestaña nueva: 403.
- En `/admin`, revocar una inscripción: el alumno pierde el acceso al curso en el próximo request.

## 4. Recorrido automatizado

Con `npm run dev` corriendo en otra terminal:

```bash
npm run test:e2e
```

`tests/e2e/happy-path.mjs` hace el recorrido del §3 con un alumno nuevo y verifica 25 puntos: el flujo completo, el progreso automático, el visor de PDF y los accesos indebidos (API de lecciones, PDFs, órdenes e inscripciones, PDF de otra lección, sin sesión). Guarda capturas en `.dev/e2e/` y termina con código ≠ 0 si algo falla. Usá `E2E_BASE_URL` para apuntar a otra URL.

Última corrida: **25/25 OK** (2026-11-10).

## 5. Sustitutos de desarrollo

| Servicio real | Sustituto | Cómo se activa |
|---|---|---|
| Mercado Pago | Simulador de pasarela (`/checkout/simulador/:orden`). *Aprobar* llama al mismo cumplimiento que va a usar el webhook. | `PAYMENT_PROVIDER=dev` |
| Cloudflare Stream | Reproductor simulado con los mismos eventos de tiempo y velocidad 1× / 8× / 32× | Sin credenciales de Cloudflare |
| Resend | Bandeja local: `.dev/outbox/*.json`, visible en `/dev/correos` | Sin `RESEND_API_KEY` |
| Google OAuth | Botón deshabilitado con aviso | Sin `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` |
| Almacenamiento de archivos | Disco local en `.uploads/` (fuera de `/public`) | Siempre, hasta configurar R2 |

**Salvaguarda:** con `NODE_ENV=production` (`next start`, previews y producción en Vercel), la app **no arranca** si `PAYMENT_PROVIDER=dev` o si falta `RESEND_API_KEY`. El reproductor simulado y `/dev/correos` solo responden fuera de producción.

## 6. Conectar los servicios reales

| Servicio | Pasos |
|---|---|
| **Google OAuth** | En Google Cloud Console → *APIs y servicios* → *Credenciales* → *ID de cliente de OAuth*, tipo **Aplicación web**. URI de redirección autorizada: `http://localhost:3000/api/auth/google/callback` (y la de cada dominio). Completar `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. |
| **Cloudflare Stream** | Crear un token de API con permiso *Stream: Edit*. Crear la signing key: `POST https://api.cloudflare.com/client/v4/accounts/<id>/stream/keys`, y copiar `id` y `jwk` de la respuesta. Completar las 5 variables `CLOUDFLARE_*` (el customer code es el subdominio `customer-<code>.cloudflarestream.com`). Después: subir el video en Cloudflare → `/admin` → *Videos* → pegar el Video ID → vincularlo a la lección. |
| **Resend** | Crear la API key, verificar el dominio (SPF y DKIM) y completar `RESEND_API_KEY` y `EMAIL_FROM`. |
| **Mercado Pago** | **Falta implementar el adaptador** ([mejoras-futuras.md](mejoras-futuras.md)). El cumplimiento ya está listo y probado con el simulador. |

## 7. Problemas comunes

| Síntoma | Causa y solución |
|---|---|
| `next start` falla con "Variables de entorno inválidas" | Es intencional: en producción no se permite el simulador ni la falta de Resend. En local, usá `npm run dev`. |
| `Another next dev server is already running` | Quedó un servidor abierto. Cerralo con `taskkill /PID <pid> /F` (Windows) o `kill <pid>`. |
| El seed dice "Ya hay cursos cargados" | Usá `SEED_RESET=1 npm run db:seed`. |
| No conecta a la base | `docker compose up -d` y revisar que `DATABASE_URI` apunte a `localhost:5434`. |
| `npm run test:e2e` no encuentra el navegador | `npx playwright install chromium`. |
| Después de cambiar una colección | `npm run generate:types`, después `npm run db:migrate:create <nombre>` y `npm run db:migrate`. |
| Aparecen `AGENTS.md` y `CLAUDE.md` en la raíz | Los genera `next dev` (Next.js 16) y están versionados. |

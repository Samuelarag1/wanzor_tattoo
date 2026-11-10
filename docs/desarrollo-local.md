# Desarrollo local y prueba del happy path

> Estado al 2026-11-10. Todo el flujo del alumno funciona en local **sin cuentas externas**: los servicios que faltan se reemplazan por sustitutos de desarrollo ([ADR-022](architecture-decisions.md#adr-022)).

## 1. Levantar el proyecto

Requisitos: Node 24, Docker.

```bash
cp .env.example .env.local        # completar PAYLOAD_SECRET (32+ caracteres)
docker compose up -d              # Postgres 17 en localhost:5434
npm install
npm run db:migrate                # aplica migrations/
npm run db:seed                   # cursos, lecciones, PDFs de muestra, productos y cuentas de prueba
npm run dev                       # http://localhost:3000
```

Para volver a cargar los datos de demo desde cero: `SEED_RESET=1 npm run db:seed`.

## 2. Cuentas de prueba (solo desarrollo)

| Rol | Dónde | Email | Contraseña |
|---|---|---|---|
| Admin (staff) | `/admin` | `admin@wanzor.local` | `wanzor-admin-dev` |
| Alumna con Principiante | `/login` | `lucia@ejemplo.com` | `demo1234` |

## 3. Recorrer el happy path

1. **Comprar:** `/academia/principiante` → *Comprar* → `/checkout/principiante`. Completar nombre y un email nuevo.
2. **Pagar:** se abre el **simulador de pasarela** (`/checkout/simulador/:orden`) → *Aprobar pago*. Ejecuta el mismo cumplimiento que el webhook real: crea al alumno, la inscripción y el email.
3. **Email:** `/checkout/resultado` → *Abrir bandeja de desarrollo* (`/dev/correos`) → *Crear mi contraseña*.
4. **Activar:** definir la contraseña → se abre la sesión en `/mi-academia`.
5. **Estudiar:**
   - **Video:** el reproductor de desarrollo simula la reproducción. El botón `1x` → `8x` → `32x` acelera la prueba. Al 90 % la lección se completa sola.
   - **PDF:** se lee página por página, con el email del alumno como marca de agua.
6. **Salir y volver a entrar:** el progreso persiste.
7. **Segunda compra** estando logueado: se suma a la misma cuenta.

El mismo recorrido, más 12 chequeos de accesos indebidos, está automatizado con Playwright: 26/26 OK el 2026-11-10.

## 4. Conectar los servicios reales (cuando se prepare el entorno)

| Servicio | Variables | Qué hacer |
|---|---|---|
| **Google OAuth** | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | En Google Cloud Console → *Credenciales* → *ID de cliente OAuth*, tipo **Aplicación web**. URI de redirección autorizada: `http://localhost:3000/api/auth/google/callback`, más la de cada dominio. |
| **Cloudflare Stream** | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN`, `CLOUDFLARE_STREAM_CUSTOMER_CODE`, `CLOUDFLARE_STREAM_SIGNING_KEY_ID`, `CLOUDFLARE_STREAM_SIGNING_KEY_JWK` | Crear un token de API con permiso *Stream: Edit*. Crear la signing key con `POST /accounts/<id>/stream/keys` y copiar `id` y `jwk`. Subir el video en Cloudflare, pegar su Video ID en `/admin → Videos` y vincular ese video a la lección. |
| **Resend** | `RESEND_API_KEY`, `EMAIL_FROM` | Verificar el dominio (SPF y DKIM). Obligatorio en producción. |
| **Mercado Pago** | `PAYMENT_PROVIDER=mercadopago`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` | **Pendiente de implementar** el adaptador (preferencia + webhook verificado). El cumplimiento ya está listo y probado con el simulador. |
| **Archivos** | — | Hoy se guardan en `.uploads/` (disco local, fuera de `/public`). Para producción: bucket privado de R2 ([ADR-011](architecture-decisions.md#adr-011)). |

## 5. Dónde está cada cosa

| Pieza | Archivos |
|---|---|
| Esquema y permisos | `collections/*.ts`, `collections/access/roles.ts`, `migrations/` |
| Sesión, login, Google | `features/auth/*`, `app/(frontend)/api/auth/google/**`, `lib/integrations/google/oauth.ts` |
| Checkout y cumplimiento | `features/checkout/*`, `app/(frontend)/checkout/**` |
| Regla de acceso | `features/enrollment/access.ts` (la única) |
| Aula, progreso y video | `features/learning/*`, `app/(frontend)/mi-academia/**`, `app/(frontend)/api/aula/**`, `lib/integrations/cloudflare-stream/client.ts` |
| PDF protegido | `lib/pdf/render.ts`, `features/learning/documents.ts`, `features/learning/components/pdf-viewer.tsx` |
| Disuasivos de copia y consola | `components/academia/content-shield.tsx`, `.protected-content` en `app/globals.css` |
| Emails | `features/notifications/emails.ts`, `lib/integrations/email/send.ts` |
| Variables de entorno | `lib/env.ts` (validación) y `.env.example` (plantilla) |

## 6. Todavía con datos de ejemplo

- `/academia`, `/academia/[slug]` y la Home siguen leyendo `lib/mock/academia.ts`. El seed usa los mismos slugs, así que los links al checkout funcionan. El paso siguiente es conectar esas páginas a `features/catalog`, para que lo editado en `/admin` se vea en la web pública.
- `/gestion` sigue siendo la demo, sin autenticación y con datos ficticios ([ADR-015](architecture-decisions.md#adr-015)).
- Los precios del seed son **provisorios** (ARS 1.000 / 1.500 / 2.000 / 3.500). Los reales se cargan en `/admin → Productos`.

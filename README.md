# Wanzor Tatt · Sitio y Academia

Sitio de la marca Wanzor Tatt y **Academia online para tatuadores**: tres niveles (Principiante, Intermedio y Profesional) y la Academia Completa. Incluye compra, cuenta del alumno, aula con video protegido y PDFs de solo lectura, seguimiento del progreso y panel de administración.

**Stack:** Next.js 16 · React 19 · TypeScript · Payload CMS 3 · PostgreSQL · Tailwind CSS 4 · Cloudflare Stream · Google OAuth 2.0 · Resend · Mercado Pago (pendiente).

## Inicio rápido

```bash
cp .env.example .env.local     # completar PAYLOAD_SECRET
docker compose up -d           # Postgres local
npm install
npm run db:migrate && npm run db:seed
npm run dev                    # http://localhost:3000
```

| Cuenta de prueba | Dónde | Credenciales |
|---|---|---|
| Admin | `/admin` | `admin@wanzor.local` / `wanzor-admin-dev` |
| Alumna | `/login` | `lucia@ejemplo.com` / `demo1234` |

Recorrido completo: comprar en `/checkout/principiante` → *Aprobar pago* en el simulador → abrir el email en `/dev/correos` → crear la contraseña → estudiar. Paso a paso en [docs/happy-path.md](docs/happy-path.md).

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` / `build` / `start` | Desarrollo, build y servidor de producción |
| `npm run typecheck` | Chequeo de tipos (strict) |
| `npm run test:e2e` | Simula el happy path y los controles de acceso (con `npm run dev` corriendo) |
| `npm run test:pagos` | Flujo de pagos contra la base: duplicados, reembolsos, avisos desordenados |
| `npm run test:seguridad` | Permisos por rol, API REST y redirecciones (con `npm run dev` corriendo) |
| `npm run db:up` | Levanta Postgres con Docker |
| `npm run db:migrate` / `db:migrate:create <nombre>` | Aplica o crea migraciones |
| `npm run db:seed` | Carga los datos de desarrollo (`SEED_RESET=1` para recargar desde cero) |
| `npm run generate:types` / `generate:importmap` | Regenera los tipos y el import map de Payload |

## Documentación

| Documento | Contenido |
|---|---|
| [docs/stack.md](docs/stack.md) | Tecnologías, arquitectura, estructura de carpetas, rutas y decisiones con sus alternativas |
| [docs/funcionamiento-esperado.md](docs/funcionamiento-esperado.md) | Qué hace la plataforma: actores, flujos, reglas de negocio y modelo de datos |
| [docs/happy-path.md](docs/happy-path.md) | Cómo simular el recorrido del alumno (manual y automatizado) y conectar los servicios reales |
| [docs/buenas-practicas.md](docs/buenas-practicas.md) | Seguridad, integridad de datos, organización del código y verificación |
| [docs/recap.md](docs/recap.md) | Qué se corrigió, pasos para unificar las ramas y lanzar, mejoras y definiciones pendientes |

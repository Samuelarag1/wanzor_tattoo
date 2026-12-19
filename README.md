# Wanzor Tatt · Sitio y Academia

Sitio de la marca Wanzor Tatt y **Academia online para tatuadores**: tres niveles (Principiante, Intermedio y Profesional) y un combo, la Academia Completa.

Incluye compra online, cuenta del alumno, aula con videos y PDFs protegidos, seguimiento del progreso y un panel de administración del contenido.

**Estado:** en desarrollo. La Academia funciona en local con simuladores; la integración con Mercado Pago está pendiente.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Framework y UI | Next.js 16 (App Router), React 19, TypeScript |
| Estilos | Tailwind CSS 4 |
| Datos, autenticación y admin | Payload CMS 3 |
| Base de datos | PostgreSQL |
| Video | Cloudflare Stream |
| Login social | Google OAuth 2.0 |
| Emails | Resend |
| Pagos | Mercado Pago (pendiente) |
| Pruebas | Playwright |

## Arquitectura

Una sola aplicación Next.js con Payload embebido: el mismo proceso sirve el sitio, el aula, el panel `/admin` y la API.

```text
app/           rutas: sitio, checkout, aula y admin
collections/   modelo de datos y permisos (Payload)
features/      lógica de negocio por dominio
lib/           configuración e integraciones externas
components/    interfaz, sin acceso a datos
migrations/    migraciones de la base
scripts/       datos de desarrollo
tests/         pruebas automatizadas
```

## Inicio rápido

Requisitos: Node.js 24, npm y Docker.

```bash
cp .env.example .env.local     # completar PAYLOAD_SECRET
npm run db:up                  # Postgres local
npm install
npm run db:migrate
npm run db:seed                # datos de desarrollo
npm run dev                    # http://localhost:3000
```

En desarrollo no hacen falta cuentas externas: los pagos, los videos y los emails usan sustitutos locales.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` / `build` / `start` | Desarrollo, build y servidor de producción |
| `npm run typecheck` | Chequeo de tipos |
| `npm run test:pagos` | Pruebas del flujo de pagos |
| `npm run test:e2e` / `test:seguridad` | Recorrido del alumno y permisos (con `npm run dev` corriendo) |
| `npm run db:migrate` / `db:migrate:create <nombre>` | Aplica o crea migraciones |
| `npm run db:seed` | Carga los datos de desarrollo |
| `npm run generate:types` / `generate:importmap` | Regenera los tipos y el import map de Payload |

La documentación detallada y el roadmap se mantienen en Notion (acceso interno).

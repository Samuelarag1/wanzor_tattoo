# Diagrama general del sistema

> Complementa [architecture-overview.md](architecture-overview.md). Los diagramas están en Mermaid y se ven en GitHub, en GitLab y en VS Code con la extensión *Markdown Preview Mermaid Support*.

## 1. Diagrama de contexto

Quién usa la plataforma y con qué sistemas externos habla.

```mermaid
flowchart LR
  V(["Visitante"])
  R(["Usuario registrado<br/>sin inscripción activa"])
  S(["Alumno inscripto"])
  A(["Administrador / Editor"])

  PLAT["Academia Wanzor<br/>Next.js + Payload en Vercel"]

  DB[("PostgreSQL<br/>Neon")]
  MP["Mercado Pago"]
  MUX["Mux<br/>video"]
  R2["Cloudflare R2<br/>archivos"]
  RS["Resend<br/>email"]

  V -- "navega y compra" --> PLAT
  R -- "inicia sesión y compra" --> PLAT
  S -- "consume cursos" --> PLAT
  A -- "administra contenido y ventas" --> PLAT

  PLAT -- "lee y escribe" --> DB
  PLAT -- "crea cobros y consulta pagos" --> MP
  MP -- "webhook de pago" --> PLAT
  PLAT -- "subidas y firma de tokens" --> MUX
  MUX -- "webhook de asset listo" --> PLAT
  PLAT -- "guarda y sirve archivos" --> R2
  PLAT -- "envía emails" --> RS
  S -- "stream HLS con token firmado" --> MUX
  V -- "paga en el checkout hosteado" --> MP
```

## 2. Arquitectura general: componentes y comunicaciones

```mermaid
flowchart LR
  subgraph clientes["Navegadores"]
    direction TB
    PUB["Visitante<br/>Usuario registrado<br/>Alumno inscripto"]
    ADMU["Admin / Editor"]
  end

  subgraph app["Vercel · aplicación Next.js 16"]
    direction TB
    PX["proxy.ts<br/>redirección optimista"]
    RSC["Server Components<br/>sitio · aula · /gestion"]
    CC["Client Components<br/>player · formularios"]
    SA["Server Actions<br/>login · checkout · completar"]
    RH["Route Handlers<br/>webhooks · progreso"]
    AZ["Autorización<br/>requireStudent · requireStaff<br/>canAccessCourse"]
    SV["Servicios de negocio<br/>features/*"]
    INT["Integraciones<br/>lib/integrations/*"]
    subgraph payload["Payload CMS 3 embebido"]
      direction TB
      ADM["/admin + REST /api/*"]
      LAPI["Local API · Auth<br/>access control · hooks"]
    end
  end

  subgraph ext["Servicios gestionados"]
    direction TB
    DB[("PostgreSQL<br/>Neon")]
    MP["Mercado Pago<br/>Checkout Pro + API"]
    MUX["Mux<br/>ingesta + CDN HLS"]
    R2["Cloudflare R2<br/>bucket privado"]
    RS["Resend<br/>email"]
  end

  PUB --> PX --> RSC
  RSC --> CC
  CC -- "invoca" --> SA
  CC -- "beacon" --> RH
  RSC --> AZ
  SA --> AZ
  RH --> AZ
  AZ --> SV
  SV --> LAPI
  LAPI --> DB
  SV --> INT
  INT --> MP
  INT --> MUX
  INT --> R2
  INT --> RS
  ADMU --> ADM --> LAPI
  MP -. "webhook firmado" .-> RH
  MUX -. "webhook firmado" .-> RH
  PUB == "stream HLS + JWT" ==> MUX
  PUB == "paga" ==> MP
  ADMU -. "subida directa" .-> MUX
```

**Cómo leerlo:**

- Todo el código propio corre en **una sola aplicación**. Las cajas internas son capas lógicas, no servicios separados.
- El navegador solo habla con terceros en tres casos, y siempre con credenciales efímeras que emite el servidor: el **stream de video** (token firmado de vida corta), la **subida de video del admin** (URL de subida de un solo uso) y el **checkout de Mercado Pago** (redirección a su página).
- Los terceros solo entran por los **Route Handlers de webhooks**, y cada uno verifica la firma.

## 3. Responsabilidades de cada componente

| Componente | Responsabilidad | Por qué existe | Qué **no** hace |
|---|---|---|---|
| **`proxy.ts`** (Next 16, ex `middleware.ts`) | Si no hay cookie de sesión, redirige a `/login?next=…` desde `/mi-academia` y `/gestion`. Puede agregar headers. | UX: evita renderizar una página privada vacía y responde rápido. | **No autoriza.** No consulta la base. Se puede eludir ([CVE-2025-29927](https://nextjs.org/blog/cve-2025-29927)), así que la seguridad real está en el servidor. |
| **Server Components** | Leer datos y renderizar. Llamar a `requireStudent()`, `requireStaff()` y `canAccessCourse()` antes de leer contenido protegido. Firmar tokens de video. | Es donde Next.js resuelve las lecturas sin exponer secretos ni consultas al cliente. | No mutan datos. No pasan documentos completos de Payload a Client Components. |
| **Client Components** | Interacción: reproductor, formularios, toggles, envío de progreso. | Lo que necesita estado del navegador o eventos. | No importan Payload, integraciones ni secretos. No deciden permisos. |
| **Server Actions** | Mutaciones que inicia nuestra UI: login, logout, activar cuenta, iniciar checkout, marcar lección completada, alta manual de acceso. | Endpoint tipado, con protección de origen incluida en Next y sin escribir APIs a mano. | No reciben llamadas de terceros. No confían en IDs ni precios que mande el cliente. |
| **Route Handlers** | Entradas HTTP que no vienen de un formulario de React: webhooks (Mercado Pago, Mux), el beacon de progreso (`navigator.sendBeacon`) y, más adelante, crons. | Los terceros necesitan una URL estable con control total del request crudo (firma, headers). | No contienen lógica de negocio: la delegan a `features/*`. |
| **Autorización** (`features/auth`, `features/enrollment`) | Saber quién es el usuario (`payload.auth`) y si puede acceder a un curso (inscripción activa y vigente). | Un único lugar para las reglas de acceso, reutilizado por páginas, actions y handlers. | No renderiza. No depende de la URL. |
| **Servicios** (`features/*`) | Reglas de negocio: cumplir una orden, calcular el progreso, armar el temario público, iniciar un checkout. | Lógica que se puede probar y leer sin conocer Next ni Payload a fondo. | No leen cookies ni headers directamente: reciben al usuario como argumento. |
| **Payload Local API y colecciones** | Esquema, migraciones, validación de campos, control de acceso por documento y campo, hooks (copiar el curso a la lección, revalidar caché), transacciones. | Persistencia y reglas de integridad en un solo lugar, generando tipos TS. | No orquesta procesos de negocio (pago → inscripción → email). |
| **Payload `/admin`** | CRUD de cursos, módulos, lecciones, recursos, productos. Listados de alumnos, órdenes y pagos para el admin. | Evita construir un back-office entero. | No muestra métricas agregadas: eso va en `/gestion`. |
| **Payload REST `/api/*`** | Lo consume el panel `/admin` (y en el futuro, una app). | Viene con Payload. | No lo usa nuestro frontend: el frontend usa la Local API. **Expone las colecciones**, por eso el access control tiene que estar bien. |
| **Auth de Payload** | Hash de contraseñas, login, cookie HTTP-only con JWT, tokens de recuperación, bloqueo por intentos fallidos. | Ya integrada y probada por la comunidad. | No conoce las inscripciones (eso lo resuelve la capa de autorización). |
| **Integraciones** (`lib/integrations/*`) | Clientes finos de APIs externas: firmar tokens de Mux, verificar firmas de webhooks, crear preferencias de Mercado Pago, enviar emails. | Aísla los SDKs y secretos de cada proveedor. Cambiar de proveedor toca un solo módulo. | No conocen Payload ni reglas de negocio. |
| **PostgreSQL (Neon)** | Fuente de verdad de todo el estado: contenido, alumnos, órdenes, pagos, inscripciones, progreso. | Relacional, transaccional, con restricciones únicas que garantizan la idempotencia. | No guarda archivos ni video. |
| **Mercado Pago** | Cobro (Checkout Pro hosteado), notificación de cambios de estado y consulta del estado real de un pago. | Procesador viable para un vendedor en Argentina. Fuera de alcance PCI. | No decide el acceso: lo decide nuestro servidor después de verificar el pago. |
| **Mux** | Recibir el video original, transcodificarlo, distribuirlo por CDN (HLS) y validar tokens de reproducción. | El streaming adaptativo y protegido no es core del negocio. | No sabe quién pagó: solo valida el token que nosotros firmamos. |
| **Cloudflare R2** | Guardar imágenes públicas y PDFs privados. | Almacenamiento persistente (el disco de Vercel es efímero), sin costo de egreso. | No aplica permisos: los aplica Payload antes de entregar un archivo privado. |
| **Resend** | Enviar emails transaccionales: activación, acceso, recuperación, comprobante. | Entregabilidad y plantillas sin servidor de correo propio. | No es la fuente de verdad: si un email falla, el acceso igual queda otorgado y el email se puede reenviar. |
| **Vercel** | Hosting, funciones serverless, variables de entorno por ambiente, firewall con rate limiting, analytics, cron (más adelante). | Deploy por git, previews por PR, sin servidores que operar. | — |
| **Sentry** **[Recomendado]** | Capturar errores del servidor y del cliente, con alertas. | Un webhook de pago que falla en silencio es el peor escenario posible. | — |

**Notificaciones:** en el MVP alcanza con el **email transaccional** (Resend), y no hacen falta push, SMS ni notificaciones in-app. Opcionalmente, el admin puede recibir un email por cada venta.

## 4. Comunicaciones

| # | Origen → destino | Canal | Autenticación | Qué viaja | Tipo |
|---|---|---|---|---|---|
| 1 | Navegador → Next.js | HTTPS | Cookie `payload-token` (HttpOnly, Secure, SameSite=Lax) | Páginas, Server Actions | Síncrono |
| 2 | Next.js → PostgreSQL | TLS (pooler de Neon) | Usuario y contraseña en `DATABASE_URI` | Consultas SQL (Drizzle, vía Payload) | Síncrono |
| 3 | Next.js → API de Mercado Pago | HTTPS | `Authorization: Bearer <MP_ACCESS_TOKEN>` | Crear preferencia, consultar pago | Síncrono |
| 4 | Navegador → Checkout Pro | HTTPS (redirección) | — (sesión de Mercado Pago) | El comprador paga en el sitio de Mercado Pago | Síncrono |
| 5 | Mercado Pago → `/api/webhooks/mercadopago` | HTTPS POST | Header `x-signature` (HMAC-SHA256 con el secreto del webhook) | `type=payment` y `data.id`. **Solo IDs**: el estado se consulta por (3). | Asíncrono, con reintentos |
| 6 | Next.js → API de Mux | HTTPS | Token ID y secreto de Mux (Basic) | Crear subida directa, consultar o borrar asset | Síncrono |
| 7 | Navegador del admin → Mux | HTTPS PUT | URL de subida de un solo uso | Archivo de video (no pasa por Vercel) | Síncrono |
| 8 | Mux → `/api/webhooks/mux` | HTTPS POST | Header `mux-signature` (HMAC) | `video.asset.ready`, `errored`, etc. | Asíncrono |
| 9 | Navegador del alumno → CDN de Mux | HTTPS | JWT de reproducción firmado por nuestro servidor (RS256, vida corta) | Manifiesto HLS y segmentos | Streaming |
| 10 | Next.js → R2 | HTTPS (API S3) | Access key con permisos solo sobre el bucket | Subir, leer y borrar archivos | Síncrono |
| 11 | Navegador → archivo privado | HTTPS | Cookie de sesión (Payload verifica el acceso) **o** URL prefirmada de pocos minutos | PDF | Síncrono |
| 12 | Next.js → Resend | HTTPS | API key | Email transaccional | Síncrono (fuera de la transacción de DB) |
| 13 | Vercel Cron → Next.js **[posterior]** | HTTPS | `Authorization: Bearer <CRON_SECRET>` | Conciliar órdenes pendientes | Programado |

## 5. Entornos y despliegue

```mermaid
flowchart LR
  subgraph dev["Local"]
    L1["next dev"] --> L2[("Neon · rama dev")]
    L1 -.-> L3["Mercado Pago sandbox<br/>+ túnel para webhooks"]
    L1 -.-> L4["Mux entorno dev · R2 bucket dev"]
  end
  subgraph pre["Preview · una por PR"]
    P1["Vercel Preview"] --> P2[("Neon · rama por PR")]
    P1 -.-> P3["Mercado Pago sandbox · Mux dev · R2 dev"]
  end
  subgraph prod["Producción"]
    X1["Vercel Production<br/>www.wanzortatt.com"] --> X2[("Neon · rama main")]
    X1 -.-> X3["Mercado Pago producción · Mux prod · R2 prod"]
  end
  GH1["GitHub · pull request"] --> P1
  GH2["GitHub · merge a main"] --> X1
```

| Tema | Recomendación | Estado |
|---|---|---|
| Región | Funciones de Vercel en `gru1` (São Paulo) y Neon en AWS `sa-east-1`, en la misma región para minimizar la latencia hacia Argentina. Verificar disponibilidad al crear el proyecto. | **[Recomendado]** |
| Ramas de DB | La integración Neon ↔ Vercel crea una rama de base por cada preview, así cada PR prueba migraciones sin tocar producción. | **[Recomendado]** |
| Migraciones | Se ejecutan con `payload migrate` en el build de producción. El *schema push* automático de Payload queda deshabilitado fuera de desarrollo. | **[Recomendado]** |
| Credenciales | Juego distinto por entorno: Mercado Pago de prueba en local y preview, de producción solo en Production. Mux tiene entornos separados. | **[Recomendado]** |
| Webhooks en local | Túnel (por ejemplo `cloudflared` o `ngrok`) o reproducción de notificaciones guardadas en `webhook_events`. | **[Recomendado]** |
| Plan de Vercel | **Pro**: el plan Hobby no admite uso comercial. | **[A definir]** (costo) |

# Modelo de datos

> **Estado:** **[Recomendado]**: modelo inicial para PostgreSQL, pendiente de validación. Reemplaza y extiende las 8 colecciones de Payload que hoy existen sin migrar (ver [current-state-audit.md §4](current-state-audit.md#4-modelo-de-datos-actual-colecciones-payload)). Como todavía no hay base de datos, **los cambios no tienen costo de migración de datos**.

## 1. Principios

| Principio | Detalle |
|---|---|
| **El esquema lo define Payload** | Cada entidad es una colección de Payload. Payload genera las tablas y las migraciones (con Drizzle por debajo) y el archivo `payload-types.ts`. Este documento describe el modelo lógico. La §8 explica cómo se traduce a tablas. |
| **IDs UUID** **[Recomendado]** | No se pueden enumerar (`/api/orders/1`, `/2`…) y sirven como `external_reference` en Mercado Pago. Es una decisión de configuración del adaptador (`idType: 'uuid'`) que **hay que tomar antes de la primera migración**. Ver [ADR-004](architecture-decisions.md#adr-004). |
| **Dinero en centavos (enteros)** | `price_cents`, `amount_cents`. Evita errores de redondeo de punto flotante en JavaScript. |
| **Emails normalizados** | `trim` y minúsculas en un hook `beforeValidate`. La unicidad se evalúa sobre el valor normalizado. |
| **Contenido archivado, no borrado** | Cursos y lecciones con `archived_at`, porque el progreso y las inscripciones dependen de ellos. |
| **Snapshots en las compras** | La orden congela el monto, la moneda y qué cursos incluía el producto. Si el admin cambia el producto después, lo vendido no cambia. |
| **Restricciones en la base de datos** | La idempotencia de pagos e inscripciones se garantiza con índices únicos en la base, no solo con código. |
| **Timestamps** | `created_at` y `updated_at` (`timestamptz`) en todas las tablas. Payload los agrega automáticamente. |

## 2. Diagrama entidad-relación

```mermaid
erDiagram
  users {
    uuid id PK
    text email UK
    text name
    enum role "admin | editor"
  }
  students {
    uuid id PK
    text email UK "minúsculas"
    text name
    timestamptz activated_at
    timestamptz last_login_at
  }
  media {
    uuid id PK
    text filename
    text alt
  }
  courses {
    uuid id PK
    text slug UK
    text title
    enum difficulty "beginner | intermediate | professional"
    int sort_order
    enum _status "draft | published"
    timestamptz archived_at
    uuid cover_image_id FK
  }
  modules {
    uuid id PK
    uuid course_id FK
    text title
    int sort_order
  }
  lessons {
    uuid id PK
    uuid module_id FK
    uuid course_id FK "copiado del módulo"
    text slug "único por curso"
    text title
    enum kind "video | text | pdf"
    int sort_order
    bool is_free_preview
    enum _status "draft | published"
    timestamptz archived_at
    uuid video_asset_id FK
  }
  video_assets {
    uuid id PK
    enum provider "mux | cloudflare_stream | bunny"
    text provider_asset_id
    text provider_upload_id
    text playback_id
    enum status "waiting_upload | processing | ready | errored"
    int duration_seconds
  }
  lesson_resources {
    uuid id PK
    uuid lesson_id FK
    uuid course_id FK
    text title
    text filename
    text mime_type
  }
  products {
    uuid id PK
    text slug UK
    text title
    enum type "single | bundle"
    int price_cents
    enum currency "ARS | USD"
    bool is_active
  }
  product_courses {
    uuid product_id PK, FK
    uuid course_id PK, FK
  }
  orders {
    uuid id PK "external_reference"
    uuid student_id FK "null si compró como invitado"
    text email
    text buyer_name
    uuid product_id FK
    jsonb snapshot
    int amount_cents
    enum currency
    enum status "pending | paid | failed | expired | refunded | needs_review"
    enum provider "mercadopago | stripe"
    text provider_checkout_id
    timestamptz fulfilled_at
  }
  payments {
    uuid id PK
    uuid order_id FK
    enum provider
    text provider_payment_id
    enum status
    int amount_cents
    jsonb raw
  }
  enrollments {
    uuid id PK
    uuid student_id FK
    uuid course_id FK
    enum status "active | revoked"
    enum source "purchase | admin_grant | free"
    uuid order_id FK
    timestamptz expires_at
    timestamptz completed_at
  }
  lesson_progress {
    uuid id PK
    uuid student_id FK
    uuid lesson_id FK
    uuid course_id FK
    enum status "in_progress | completed"
    int last_position_seconds
    int max_position_seconds
    timestamptz completed_at
  }
  certificates {
    uuid id PK
    uuid student_id FK
    uuid course_id FK
    uuid enrollment_id FK
    text code UK
    timestamptz issued_at
  }
  webhook_events {
    uuid id PK
    enum provider
    text event_type
    text resource_id
    bool signature_valid
    enum status
    jsonb payload
  }

  courses ||--o{ modules : "contiene"
  modules ||--o{ lessons : "contiene"
  courses ||--o{ lessons : "course_id copiado"
  lessons |o--o| video_assets : "reproduce"
  lessons ||--o{ lesson_resources : "adjunta"
  media |o--o{ courses : "portada"
  products ||--|{ product_courses : "otorga"
  courses ||--o{ product_courses : "incluido en"
  products ||--o{ orders : "se compra en"
  students |o--o{ orders : "realiza"
  orders ||--o{ payments : "intentos de cobro"
  orders |o--o{ enrollments : "origina"
  students ||--o{ enrollments : "tiene"
  courses ||--o{ enrollments : "habilita"
  students ||--o{ lesson_progress : "registra"
  lessons ||--o{ lesson_progress : "se mide en"
  enrollments ||--o| certificates : "certifica"
  users |o--o{ enrollments : "alta manual"
```

El diagrama muestra los campos principales. Las tablas de la §3 tienen el detalle completo.

## 3. Entidades

Notación: **PK** clave primaria · **FK** clave foránea · **UQ** único · **NN** not null. Payload agrega automáticamente `created_at` y `updated_at`, y en las colecciones con auth, `hash`, `salt`, `reset_password_token`, `reset_password_expiration`, `login_attempts` y `lock_until`. No se repiten en cada tabla.

### 3.1 `users`: staff

**Responsabilidad:** las personas que administran la plataforma. Son las únicas que pueden entrar al `/admin` y a `/gestion`. Ya existe: solo se agrega el rol.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `email` | text | NN, UQ |
| `name` | text | NN |
| `role` | enum `staff_role` (`admin`, `editor`) | NN, default `editor` |

- **Índices:** UQ(`email`).
- **Relaciones:** `enrollments.granted_by` (altas manuales) y `video_assets.created_by`.

### 3.2 `students`: alumnos

**Responsabilidad:** la identidad y las credenciales del alumno. **No guarda qué cursos tiene**: eso se deriva de `enrollments`. "Usuario registrado" y "alumno inscripto" son el mismo registro: la diferencia es si tiene inscripciones activas.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `email` | text | NN, UQ, normalizado |
| `name` | text | NN |
| `activated_at` | timestamptz | null hasta que define su contraseña por primera vez |
| `last_login_at` | timestamptz | null |

- **Índices:** UQ(`email`).
- **Relaciones:** 1:N con `orders`, `enrollments`, `lesson_progress` y `certificates`.
- `activated_at` permite que el admin vea quién pagó y nunca activó su cuenta, y le reenvíe el email.

### 3.3 `courses`: cursos (hoy `levels`)

**Responsabilidad:** lo que se **consume**. Guarda el contenido de venta (público) y agrupa los módulos. Cada nivel (Principiante, Intermedio, Profesional) es un curso.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `slug` | text | NN, UQ, formato `^[a-z0-9-]+$` |
| `title` | text | NN |
| `tagline` | text | |
| `summary` | text | Resumen para tarjetas |
| `difficulty` | enum (`beginner`, `intermediate`, `professional`) | null permitido, para cursos fuera de la escalera |
| `sort_order` | integer | NN, default 0 |
| `cover_image_id` | uuid | FK → `media`, ON DELETE SET NULL |
| `outcomes`, `audience`, `includes`, `how_it_works` | jsonb (Lexical) | Hoy `resultado`, `paraQuien`, `queIncluye`, `comoFunciona` |
| `faq` | tabla hija `courses_faq` (`question`, `answer`, `_order`) | |
| `_status` | enum (`draft`, `published`) | Lo gestionan los borradores de Payload |
| `published_at` | timestamptz | |
| `archived_at` | timestamptz | null. Si tiene valor, el curso sale del catálogo pero los inscriptos conservan el acceso. |

- **Índices:** UQ(`slug`), (`_status`, `sort_order`).
- **Relaciones:** 1:N con `modules`, `lessons` (copia) y `enrollments`. N:M con `products`.

### 3.4 `modules`

**Responsabilidad:** agrupar y ordenar las lecciones dentro de un curso.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `course_id` | uuid | NN, FK → `courses` (borrado bloqueado si tiene lecciones) |
| `title` | text | NN |
| `sort_order` | integer | NN |

- **Índices:** (`course_id`, `sort_order`).

### 3.5 `lessons`

**Responsabilidad:** la unidad de contenido. Puede tener video, texto enriquecido y recursos adjuntos. `kind` define cómo se presenta en el aula.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `module_id` | uuid | NN, FK → `modules` |
| `course_id` | uuid | NN, FK → `courses`. **Lo completa un hook** a partir del módulo (patrón que ya existe). |
| `slug` | text | NN. **UQ(`course_id`, `slug`)**. |
| `title` | text | NN |
| `kind` | enum `lesson_kind` (`video`, `text`, `pdf`) | NN |
| `sort_order` | integer | NN |
| `body` | jsonb (Lexical) | |
| `video_asset_id` | uuid | FK → `video_assets`, UQ, null. Obligatorio para publicar si `kind = video` (validación en un hook). |
| `is_free_preview` | boolean | default false **[A definir, N6]** |
| `_status` | enum (`draft`, `published`) | Borradores de Payload |
| `archived_at` | timestamptz | null |

- **Índices:** UQ(`course_id`, `slug`), (`module_id`, `sort_order`), (`course_id`, `_status`).
- **Por qué copiar `course_id`:** el control de acceso y el cálculo del progreso filtran por curso con un solo índice, sin pasar por `modules`.
- **Acceso por campo:** `title`, `kind` y la duración son públicos para el temario. `body` y `video_asset_id` solo los ve el staff o un alumno inscripto.

### 3.6 `video_assets`

**Responsabilidad:** representar un video en el proveedor externo y su ciclo de vida (subida → procesamiento → listo). Separa de la lección los identificadores externos y los datos sensibles.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `provider` | enum `video_provider` (`mux`, `cloudflare_stream`, `bunny`) | NN, default `mux` |
| `provider_upload_id` | text | UQ(`provider`, `provider_upload_id`), null |
| `provider_asset_id` | text | UQ(`provider`, `provider_asset_id`), null mientras sube |
| `playback_id` | text | null. Solo de política `signed`. |
| `status` | enum (`waiting_upload`, `processing`, `ready`, `errored`) | NN |
| `duration_seconds` | integer | Lo informa el proveedor |
| `aspect_ratio` | text | |
| `original_filename` | text | Referencia para el admin |
| `error_message` | text | |
| `created_by` | uuid | FK → `users` |

- **Índices:** los dos UQ compuestos y (`status`).
- **Por qué es una entidad aparte:**
  1. El estado cambia de forma asíncrona, por webhook.
  2. Permite reemplazar el video de una lección sin perder el progreso.
  3. Si mañana se cambia de proveedor, solo cambian `provider` y los IDs.
  4. Se le puede aplicar control de acceso por campo sin tocar la lección.
- **Acceso:** solo staff. El `playback_id` llega al alumno únicamente a través del Server Component, después de verificar su inscripción.

### 3.7 `lesson_resources`: archivos protegidos

**Responsabilidad:** PDFs y descargables de una lección. Es una colección de *upload* de Payload guardada en un **bucket privado de R2**, con el mismo control de acceso que las lecciones.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `lesson_id` | uuid | NN, FK → `lessons` |
| `course_id` | uuid | NN, FK → `courses`, lo copia un hook |
| `title` | text | NN |
| `filename`, `mime_type`, `filesize` | text / text / integer | Campos de upload de Payload. MIME permitido: `application/pdf` (ampliable). |
| `sort_order` | integer | |

- **Índices:** (`lesson_id`), (`course_id`).
- Una lección `kind = pdf` es una lección cuyo contenido principal es su primer recurso.

### 3.8 `media`: imágenes públicas

**Responsabilidad:** portadas, fotos del instructor e imágenes del copy. **Lectura pública**. Ya existe: se restringe a `image/*` y se excluyen los PDFs.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `alt` | text | NN (accesibilidad) |
| `filename`, `mime_type`, `filesize`, `width`, `height` | — | Campos de upload de Payload |

### 3.9 `products` y `product_courses`

**Responsabilidad:** lo que se **vende**. Un producto otorga uno o más cursos. La Academia Completa es un producto `bundle` que otorga los tres. Separarlo de `courses` permite cambiar precios, armar combos o hacer promociones sin tocar el contenido. Ya existe.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `slug` | text | NN, UQ |
| `title` | text | NN |
| `type` | enum (`single`, `bundle`) | NN |
| `price_cents` | integer | NN, CHECK ≥ 0. Con 0 sería gratuito (futuro). |
| `currency` | enum (`ARS`, `USD`) | NN **[A definir, N2]** |
| `is_active` | boolean | NN, default true. Si es false, no se puede comprar. |
| `featured` | boolean | Destacado en la Home |
| `sort_order` | integer | |

`product_courses` (N:M): PK(`product_id`, `course_id`), las dos columnas FK. En Payload es un campo relación `hasMany`, guardado en `products_rels`.

- **Índices:** UQ(`slug`), (`is_active`, `sort_order`).

### 3.10 `orders`

**Responsabilidad:** la **intención de compra**: quién compra qué, por cuánto, y su estado de cumplimiento. Se crea **antes** de ir a Mercado Pago. Su `id` viaja como `external_reference`.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `student_id` | uuid | FK → `students`, null hasta que se cumple (si compró como invitado) |
| `email` | text | NN, normalizado |
| `buyer_name` | text | NN |
| `product_id` | uuid | NN, FK → `products` (borrado bloqueado) |
| `snapshot` | jsonb | NN: `{ productTitle, courseIds[], priceCents, currency }` al momento de comprar |
| `amount_cents` | integer | NN, CHECK > 0 |
| `currency` | enum | NN |
| `status` | enum `order_status` (`pending`, `paid`, `failed`, `expired`, `refunded`, `needs_review`) | NN, default `pending` |
| `provider` | enum `payment_provider` (`mercadopago`, `stripe`) | NN |
| `provider_checkout_id` | text | `preference_id` de Mercado Pago. UQ(`provider`, `provider_checkout_id`). |
| `paid_at`, `fulfilled_at` | timestamptz | |
| `access_email_sent_at` | timestamptz | Para reintentar el email si falló |

- **Índices:** (`email`), (`student_id`), (`status`, `created_at`), UQ(`provider`, `provider_checkout_id`).
- **Relaciones:** N:1 con `products` y `students`. 1:N con `payments` y `enrollments`.

### 3.11 `payments`

**Responsabilidad:** cada **transacción** que informa el proveedor. Una orden puede tener varias: un intento rechazado y uno aprobado, o un pago aprobado y su reembolso. Es la base de la idempotencia de los webhooks.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `order_id` | uuid | NN, FK → `orders` |
| `provider` | enum `payment_provider` | NN |
| `provider_payment_id` | text | NN. **UQ(`provider`, `provider_payment_id`)**. |
| `status` | enum (`pending`, `in_process`, `approved`, `rejected`, `cancelled`, `refunded`, `charged_back`) | NN, normalizado |
| `status_detail` | text | Detalle crudo del proveedor |
| `amount_cents` | integer | NN |
| `currency` | text | NN |
| `method` | text | `payment_type_id` (por ejemplo `credit_card`, `account_money`, `ticket`) |
| `installments` | integer | |
| `payer_email` | text | Puede diferir del email de la orden |
| `approved_at` | timestamptz | |
| `raw` | jsonb | Respuesta del proveedor, **saneada** (sin datos innecesarios del pagador) |

- **Índices:** UQ(`provider`, `provider_payment_id`), (`order_id`).

### 3.12 `enrollments`: fuente de verdad del acceso

**Responsabilidad:** "el alumno X puede acceder al curso Y". Todo control de acceso al contenido consulta **solo** esta tabla.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `student_id` | uuid | NN, FK → `students` |
| `course_id` | uuid | NN, FK → `courses` |
| `status` | enum (`active`, `revoked`) | NN |
| `source` | enum (`purchase`, `admin_grant`, `free`) | NN |
| `order_id` | uuid | FK → `orders`, null. CHECK: `source = purchase` ⇒ `order_id` NN. |
| `granted_by` | uuid | FK → `users`, en altas manuales |
| `granted_at` | timestamptz | NN |
| `expires_at` | timestamptz | null = de por vida **[A definir, N3]** |
| `revoked_at`, `revoke_reason` | timestamptz / text | |
| `completed_at` | timestamptz | La primera vez que llega al 100 % |

- **Restricción clave:** **UQ(`student_id`, `course_id`)**. Un alumno tiene como máximo una inscripción por curso. Si compra de nuevo, la existente se reactiva. Esto hace imposible la duplicación.
- **Índices:** el UQ anterior cubre "cursos de un alumno" y la verificación de acceso. (`course_id`, `status`) para métricas.
- **Regla de acceso:** `status = 'active' AND (expires_at IS NULL OR expires_at > now())`. El vencimiento se calcula al leer, así no hace falta ningún proceso que actualice estados.

### 3.13 `lesson_progress`

**Responsabilidad:** el progreso individual de un alumno en una lección. Las reglas están en [business-flows.md §3.4](business-flows.md#34-seguimiento-del-aprendizaje).

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `student_id` | uuid | NN, FK → `students` |
| `lesson_id` | uuid | NN, FK → `lessons` |
| `course_id` | uuid | NN, FK → `courses` (copia, para calcular el %) |
| `status` | enum (`in_progress`, `completed`) | NN |
| `last_position_seconds` | integer | NN, default 0, CHECK ≥ 0 |
| `max_position_seconds` | integer | NN, default 0, CHECK ≥ 0 |
| `completed_at` | timestamptz | |
| `completion_source` | enum (`auto`, `manual`) | |

- **Índices:** **UQ(`student_id`, `lesson_id`)** (habilita el `UPSERT`), (`student_id`, `course_id`, `status`) para el porcentaje y (`student_id`, `updated_at` DESC) para "continuar donde dejaste".
- **Sin FK a `enrollments` a propósito:** si un alumno pierde el acceso y lo recupera, su progreso sigue ahí.

### 3.14 `certificates` **[posterior al MVP · A definir, N7]**

**Responsabilidad:** constancia de que un alumno completó un curso, verificable con un código público.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `student_id`, `course_id`, `enrollment_id` | uuid | NN, FK |
| `code` | text | NN, UQ (para `/certificados/<code>`) |
| `student_name_snapshot`, `course_title_snapshot` | text | NN: el certificado no cambia si después cambian los nombres |
| `issued_at` | timestamptz | NN |
| `revoked_at` | timestamptz | |

- **Índices:** UQ(`code`), UQ(`student_id`, `course_id`).

### 3.15 `webhook_events`

**Responsabilidad:** registro de auditoría de todo lo que llega de terceros. Sirve para depurar ("¿llegó la notificación de este pago?") y para reproducir eventos en desarrollo. **No** garantiza la idempotencia: eso lo hacen `payments` y `enrollments`.

| Campo | Tipo | Restricciones |
|---|---|---|
| `id` | uuid | PK |
| `provider` | enum (`mercadopago`, `mux`, `stripe`) | NN |
| `event_type` | text | Por ejemplo `payment`, `video.asset.ready` |
| `resource_id` | text | `data.id` del proveedor |
| `request_id` | text | `x-request-id` si existe |
| `signature_valid` | boolean | NN |
| `status` | enum (`received`, `processed`, `ignored`, `failed`) | NN |
| `error` | text | |
| `payload` | jsonb | Cuerpo recibido |
| `received_at`, `processed_at` | timestamptz | |

- **Índices:** (`provider`, `resource_id`), (`status`, `received_at`).
- **Retención:** purgar después de 90 días **[Recomendado]**.

## 4. Relaciones clave

| Relación | Diseño | Por qué |
|---|---|---|
| **Curso → módulos → lecciones** | Jerarquía estricta de dos niveles, con `sort_order` en cada nivel. La lección guarda una copia de `course_id`. | Refleja el temario real (y la UI que ya existe). La copia evita joins en las consultas más frecuentes. |
| **Producto ↔ curso** | N:M | Un nivel suelto otorga un curso y el bundle otorga tres. Los precios viven en el producto. |
| **Alumno ↔ curso** | A través de `enrollments`, único por par | El acceso es por curso y no depende de cómo se obtuvo (compra, alta manual, gratis). |
| **Pago → acceso** | `payments` → `orders` → `enrollments` (con `order_id` como trazabilidad) | Un pago aprobado **origina** inscripciones, pero no **es** el acceso. Así se pueden hacer altas manuales, revocaciones por reembolso y vencimientos sin tocar los pagos. |
| **Progreso individual** | `lesson_progress` único por (alumno, lección) | Una sola fila por lección y alumno, que se actualiza con `UPSERT`. El porcentaje del curso se deriva. |
| **Videos externos** | `lessons.video_asset_id` → `video_assets` (`provider` + IDs) | Los IDs externos están aislados, el proveedor se puede cambiar y el estado es asíncrono. |

## 5. Entidades evaluadas y no incluidas

| Entidad | Decisión | Justificación | Cuándo reconsiderar |
|---|---|---|---|
| `Role` / `Permission` (tablas) | **No.** Se usa un enum en `users.role`. | Hay dos roles de staff fijos y los alumnos son otra colección. Una tabla de permisos sería sobrearquitectura. | Con más de 3 roles o permisos por curso (instructores) |
| `Category` | **No** en el MVP. Se usa `courses.difficulty`. | 3 a 6 cursos ordenados por nivel no necesitan categorías. | Con más de ~8 cursos o filtros en el catálogo |
| `Instructor` | **No** | Hay un solo instructor. Sus datos son contenido del sitio. | Con varios instructores |
| `Coupon` / `Discount` | **No** | No es un requisito. | Si el negocio lo pide |
| `Session` | **No** | La auth de Payload usa JWT en cookie. | Si se limitan las sesiones concurrentes (N11) |
| `Invoice` | **No** | La facturación se hace fuera de la plataforma (N10). | Si se integra ARCA |
| `CourseEdition` | **No** en el MVP | Ver §6 | Ver §6 |

## 6. Versionado de cursos

El pedido contempla que "un curso tenga múltiples versiones o actualizaciones futuras". Hay dos niveles posibles:

**Nivel 1: actualizaciones continuas (MVP) [Recomendado]**

- **Borradores y versiones de Payload** (`versions.drafts`): el staff edita sin afectar a los alumnos hasta publicar, con historial y posibilidad de volver atrás.
- **Archivado en vez de borrado:** una lección retirada deja de contar para el porcentaje, pero no se pierde el progreso histórico.
- **Reemplazo de video:** se crea un `video_asset` nuevo en la misma lección y el progreso se conserva.
- Todos los inscriptos ven siempre la **versión vigente** ("acceso a las actualizaciones incluido", lo habitual en el mercado).

**Nivel 2: ediciones separadas (posterior, solo si el negocio lo necesita)**

Aplica si, por ejemplo, la "Edición 2028" del curso tiene contenido distinto, los compradores nuevos acceden solo a ella y los anteriores conservan la suya:

```text
course_editions (id, course_id FK, name, published_at)
modules.course_id      → modules.edition_id
enrollments            + edition_id FK
products_courses       → apuntaría a ediciones
```

Es una migración moderada (agregar una tabla y reasignar FKs), y no hace falta anticiparla. Si la política es "acceso de por vida a la versión vigente", el nivel 2 nunca hace falta **[A definir, N15]**.

## 7. Consultas críticas e índices que las cubren

| Consulta | Frecuencia | Índice |
|---|---|---|
| ¿El alumno X tiene acceso al curso Y? | En cada vista de lección y cada beacon de progreso | UQ `enrollments(student_id, course_id)` |
| Temario publicado de un curso, ordenado | Cada vista del aula y del detalle público | `modules(course_id, sort_order)`, `lessons(course_id, _status)` |
| Porcentaje de un alumno en un curso | En el aula y en el dashboard | `lesson_progress(student_id, course_id, status)` |
| Upsert de progreso | Unas 4 por minuto por alumno activo | UQ `lesson_progress(student_id, lesson_id)` |
| "Continuar donde dejaste" | En el dashboard | `lesson_progress(student_id, updated_at DESC)` |
| Procesar un webhook de pago | Por evento | UQ `payments(provider, provider_payment_id)`, PK `orders` |
| Ventas por estado y fecha | En el panel admin | `orders(status, created_at)` |

## 8. Cómo se traduce a Payload

| Concepto lógico | En Payload | En Postgres (generado) |
|---|---|---|
| Entidad | `CollectionConfig` en `collections/` | Tabla con el slug en snake_case |
| FK simple | Campo `relationship` (un solo `relationTo`, sin `hasMany`) | Columna `<campo>_id` |
| N:M | `relationship` con `hasMany: true` | Tabla `<colección>_rels` |
| Enum | Campo `select` | Tipo `enum` de Postgres |
| Tabla hija (FAQ) | Campo `array` | Tabla `<colección>_<campo>` |
| Índice o único compuesto | `indexes: [{ fields: [...], unique: true }]` en la colección | Índice compuesto |
| Borradores y versiones | `versions: { drafts: true }` | Columna `_status` y tabla `_<colección>_v` |
| Copias y normalizaciones | Hooks `beforeValidate` / `beforeChange` | — |
| Control de acceso | `access` por colección y por campo | — (se aplica en la aplicación) |

### Migración desde las colecciones actuales

| Hoy | Propuesto | Cambio |
|---|---|---|
| `users` | `users` | + `name`, + `role` |
| `students` | `students` | + `activated_at`, `last_login_at`. Normalizar el email. |
| `levels` | `courses` | Renombrar. Campos de copy en inglés (las etiquetas del admin siguen en español). + drafts, `archived_at`, `difficulty`. |
| `modules` | `modules` | `level` → `course` |
| `lessons` | `lessons` | + `slug`, `kind`, drafts, `archived_at`. `bunnyVideoId` → `video_asset`. `attachments` → `lesson_resources`. |
| `media` | `media` | Solo imágenes, `alt` obligatorio |
| `products` | `products` | `price` → `price_cents`, `levels` → `courses`, + `is_active` |
| `orders` | `orders` + `payments` | Se separan la orden y la transacción. `mpPaymentId` pasa a `payments.provider_payment_id`. |
| — | `enrollments`, `lesson_progress`, `video_assets`, `lesson_resources`, `webhook_events` | Nuevas |
| — | `certificates` | Posterior al MVP |

`lib/mock/academia.ts` sirve como **datos semilla**: los 3 cursos, sus módulos y lecciones y los 4 productos se cargan con un script de seed. La UI se valida contra la base desde el primer día.

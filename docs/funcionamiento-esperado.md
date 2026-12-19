# Funcionamiento esperado

> Qué tiene que hacer la plataforma, para quién y con qué reglas. Estado al 2026-11-10.

## 1. El producto

La **Academia Wanzor Tatt** vende formación online para tatuadores: tres niveles (**Principiante**, **Intermedio** y **Profesional**) y un combo, la **Academia Completa**. Cada nivel es un curso con módulos y lecciones de video, de lectura o de PDF.

El recorrido que pidió el cliente: **compra → pago aprobado → cuenta habilitada → email de acceso → login → contenido**. El acceso es personal, y el contenido no se puede ver sin comprar ni descargar.

## 2. Actores y permisos

| Actor | Quién es | Puede |
|---|---|---|
| **Visitante** | Sin sesión | Ver el sitio y el catálogo, comprar como invitado, ingresar o recuperar la contraseña |
| **Alumno registrado** | Tiene cuenta, sin cursos (por ejemplo, entró con Google sin comprar) | Ver su panel con los niveles bloqueados y comprar |
| **Alumno inscripto** | Tiene al menos una inscripción activa | Ver los videos y PDFs **solo de sus cursos**, registrar progreso y comprar más niveles |
| **Editor** (staff) | `users.role = editor` | Gestionar cursos, módulos, lecciones, videos, PDFs, imágenes y productos en `/admin`; ver alumnos, órdenes y pagos |
| **Administrador** (staff) | `users.role = admin` | Lo mismo que un editor, más dar o revocar accesos (inscripciones), crear, editar y borrar alumnos, y gestionar el staff. Las órdenes y los pagos son de solo lectura para todos |

Ningún alumno entra al `/admin`: lo verifica el test, que redirige a `/admin/unauthorized`. Ningún alumno puede leer órdenes, pagos, PDFs originales ni el contenido de las lecciones por la API REST.

## 3. Flujos

### 3.1 Compra y alta de la cuenta

```mermaid
sequenceDiagram
  actor C as Comprador
  participant W as Checkout (Server Action)
  participant DB as Base de datos
  participant P as Proveedor de pago<br/>(simulador · Mercado Pago)
  participant F as Cumplimiento
  participant E as Email

  C->>W: nombre + email
  W->>DB: lee producto, precio y cursos
  W->>DB: crea la orden (pending) con snapshot
  W-->>C: redirige a pagar
  C->>P: paga
  P->>F: pago confirmado (en producción: webhook verificado)
  F->>DB: transacción: registra el pago, busca o crea al alumno, crea las inscripciones, orden pagada
  F->>E: email de acceso (fuera de la transacción)
  E-->>C: "Crear mi contraseña" (link de 48 h)
  C->>W: vuelve a /checkout/resultado
  W->>DB: lee el estado de la orden (no aprueba nada)
```

**Reglas:**

- El precio, la moneda y los cursos salen **de la base**, nunca del formulario. La orden guarda un **snapshot** (producto, cursos, precio), así que lo vendido no cambia si después se edita el producto.
- Si el comprador **ya tiene sesión**, la compra va a su cuenta aunque escriba otro email (el campo queda bloqueado).
- Si el email ya tenía cuenta, solo se suman las inscripciones. Una inscripción revocada se reactiva.
- Si el monto o la moneda del pago no coinciden con la orden, la orden pasa a **requiere revisión** y no se da acceso.
- Un pago repetido o una notificación duplicada no duplican nada. Cada paso es idempotente y está protegido por índices únicos.
- **El estado de la orden se deriva de todos sus pagos** (`features/checkout/order-status.ts`), no del último aviso recibido. Un aviso repetido o atrasado da el mismo resultado, y un pago reembolsado no vuelve a "aprobado".
- Si el cliente pagó dos veces y se devuelve uno, conserva el acceso. Un reembolso solo revoca los cursos que no cubra otra orden pagada del mismo alumno.
- Comprar con una inscripción vencida la renueva como acceso permanente.
- Con sesión iniciada no se puede comprar algo que ya se tiene completo.
- Una orden en **requiere revisión** se resuelve en el proveedor (reembolso) o creando la inscripción a mano. El estado no se edita.
- La página de resultado solo **muestra** el estado. Mientras está pendiente se refresca sola cada 4 segundos.

**Estados de la orden:**

```mermaid
stateDiagram-v2
  [*] --> pending: se crea al ir a pagar
  pending --> paid: algún pago aprobado con el monto exacto
  pending --> failed: todos rechazados o cancelados
  failed --> pending: nuevo intento pendiente (efectivo)
  failed --> paid: nuevo intento aprobado
  pending --> needs_review: cobrado por otro monto o moneda
  paid --> refunded: no queda ningún pago válido → acceso revocado
  needs_review --> refunded: se devuelve el cobro
```

### 3.2 Ingreso

| Método | Cómo funciona |
|---|---|
| **Activar cuenta** | El link del email de acceso (o de "recuperar contraseña") lleva a `/activar-cuenta?token=…`. Ahí se define la contraseña y se abre la sesión. El token vence en 48 h y se usa una sola vez. |
| **Email y contraseña** | `/login`. Si falla, el mensaje es el mismo exista o no la cuenta. A los 5 intentos fallidos, la cuenta se bloquea 15 minutos. |
| **Recuperar contraseña** | `/recuperar-contrasena`. La respuesta siempre es "si el email tiene cuenta, te enviamos un link". También sirve para quien nunca activó su cuenta. |
| **Google** | "Continuar con Google" (ver abajo). Funciona aunque la cuenta se haya creado con una compra como invitado. |
| **Cerrar sesión** | Revoca la sesión en la base y borra la cookie. |

```mermaid
sequenceDiagram
  actor A as Alumno
  participant S as /api/auth/google
  participant G as Google
  participant CB as /api/auth/google/callback
  participant DB as Base de datos

  A->>S: Continuar con Google
  S-->>A: cookie temporal (state, nonce, PKCE) + redirección
  A->>G: elige la cuenta
  G-->>CB: code + state
  CB->>CB: compara el state con la cookie
  CB->>G: canjea el code (con el verificador PKCE)
  G-->>CB: ID token
  CB->>CB: verifica firma, emisor, audiencia, vencimiento y nonce
  CB->>DB: alumno por googleSub · si no, por email verificado (y lo vincula) · si no, lo crea
  CB-->>A: cookie de sesión de Payload → /mi-academia
```

- Solo se vincula por email si **Google marca el email como verificado**.
- Si ese email ya está vinculado a **otra** cuenta de Google, no se pisa: se pide entrar con contraseña.
- La sesión es la misma que la del login con contraseña: misma cookie (`HttpOnly`, `SameSite=Lax`, 7 días), misma revocación.

### 3.3 Aula

- **Panel** (`/mi-academia`): todos los niveles publicados, marcando los activos y los bloqueados, con "continuar donde lo dejaste", métricas (niveles activos, lecciones completadas, minutos vistos, avance) y una oferta de la Academia Completa si falta algún nivel.
- **Curso** (`/mi-academia/[curso]`): el temario con el estado de cada lección. Sin inscripción, se muestra bloqueado aunque se entre por URL directa.
- **Lección** (`/mi-academia/[curso]/[lección]`): el video o el PDF, la descripción, los materiales de lectura, "marcar como completada", anterior / siguiente y el temario lateral. La lección de un curso no comprado redirige al curso bloqueado.

**Regla de acceso (la única):** inscripción con `status = active` y `expiresAt` vacío o en el futuro. Se aplica en el servidor en cada página, en cada beacon de progreso, en cada página de PDF y antes de firmar cada token de video.

### 3.4 Video y progreso

```mermaid
sequenceDiagram
  actor A as Alumno
  participant L as Página de la lección
  participant CF as Cloudflare Stream
  participant P as /api/aula/progreso

  A->>L: abre la lección
  L->>L: sesión + inscripción
  L->>L: firma un token (RS256, vence en max(2 h, 3 × duración), sin descarga)
  L-->>A: player con el token
  A->>CF: reproduce (solo desde nuestro dominio)
  loop cada 15 s, al pausar, al terminar y al salir de la página
    A->>P: { lección, posición }
    P->>P: sesión + inscripción · guarda posición y máximo visto
  end
  P-->>A: completada al llegar al 90 % → se actualiza el temario
```

- Se guarda una fila por (alumno, lección): la **última posición** (para retomar) y el **máximo visto**.
- La lección se completa **sola** al ver el 90 % de la duración, y nunca se "descompleta" sola. El alumno puede marcarla o desmarcarla a mano. Los textos y PDFs se completan a mano.
- Cuando se completan todas las lecciones publicadas de un curso, la inscripción registra `completedAt`.
- El porcentaje del curso se calcula al leer (completadas / publicadas no archivadas).
- **Sin cuenta de Cloudflare** (desarrollo), un reproductor simulado emite los mismos eventos. Tiene velocidad 1×, 8× o 32× para probar el 90 % rápido.

### 3.5 PDFs de solo lectura

```mermaid
sequenceDiagram
  actor A as Alumno
  participant V as Visor PDF
  participant R as /api/aula/pdf/:lección/:pdf/:página
  participant S as Almacenamiento privado

  A->>V: abre la lección
  loop por cada página visible
    V->>R: pide la página N
    R->>R: sesión + inscripción + el PDF pertenece a la lección
    R->>S: lee el PDF (nunca se envía)
    R->>R: renderiza la página y dibuja "email · fecha" en diagonal
    R-->>V: imagen WebP (no-store)
  end
```

- No hay botón de descarga, impresión ni selección de texto, y la URL del archivo original devuelve 403.
- Una captura de pantalla es posible, como en cualquier sitio, pero lleva el email del alumno.

### 3.6 Disuasivos en el aula

En `/mi-academia` se bloquean el clic derecho, arrastrar, seleccionar, copiar, imprimir, guardar, ver el código fuente y los atajos de las herramientas de desarrollo.

**Ningún sitio puede impedir que se abra la consola desde el menú del navegador.** Por eso la protección real está en el servidor: no hay nada aprovechable que extraer ([buenas-practicas.md](buenas-practicas.md)).

### 3.7 Administración del contenido (`/admin`)

1. **Cursos:** título, slug, orden, ícono, portada y copy de venta (qué vas a conseguir, para quién es, qué incluye, cómo funciona, FAQ). Se guardan como **borrador** hasta publicarlos.
2. **Módulos:** pertenecen a un curso y tienen orden. Desde el módulo se ven y crean sus lecciones.
3. **Lecciones:** tipo (video, texto o PDF), orden, duración, descripción y contenido. El curso se completa solo a partir del módulo. Desde la misma lección se crea el video o se suben los PDFs. Tienen borradores y se pueden **archivar** (salen del aula sin perder el progreso).
4. **Videos:** se sube el video en Cloudflare Stream y se pega su ID. Al guardar se lo protege (URL firmada y orígenes permitidos) y se traen el estado y la duración.
5. **PDFs de lecciones:** solo PDF, cuenta las páginas al subir. Solo los ve el staff.
6. **Productos:** cursos que otorga, precio en centavos (vacío = "Próximamente", no se puede comprar), moneda, a la venta y destacado.
7. **Inscripciones:** un admin puede dar acceso a mano (queda registrado como alta manual, con quién la otorgó) o revocarlo.
8. **Órdenes, pagos y progreso:** de lectura para seguimiento.

## 4. Modelo de datos

```mermaid
erDiagram
  courses ||--o{ modules : contiene
  modules ||--o{ lessons : contiene
  courses ||--o{ lessons : "copia del curso"
  lessons }o--o| video_assets : reproduce
  lessons }o--o{ lesson_resources : "PDFs"
  media |o--o{ courses : portada
  products }o--|{ courses : otorga
  products ||--o{ orders : "se compra en"
  students |o--o{ orders : realiza
  orders ||--o{ payments : "intentos de cobro"
  orders |o--o{ enrollments : origina
  students ||--o{ enrollments : tiene
  courses ||--o{ enrollments : habilita
  users |o--o{ enrollments : "alta manual"
  students ||--o{ lesson_progress : registra
  lessons ||--o{ lesson_progress : "se mide en"

  courses {
    uuid id PK
    text slug UK
    text title
    int sort_order
    enum _status "draft | published"
    timestamptz archived_at
  }
  lessons {
    uuid id PK
    uuid module_id FK
    uuid course_id FK
    text slug "UK por curso"
    enum kind "video | text | pdf"
    int duration_seconds
    enum _status "draft | published"
  }
  video_assets {
    uuid id PK
    text provider_asset_id UK
    enum status "pending | processing | ready | errored"
    int duration_seconds
  }
  products {
    uuid id PK
    text slug UK
    enum type "single | bundle"
    int price_cents
    enum currency "ARS | USD"
    bool is_active
  }
  orders {
    uuid id PK
    text email
    uuid student_id FK
    jsonb snapshot
    int amount_cents
    enum status "pending | paid | failed | expired | refunded | needs_review"
    enum provider "dev | mercadopago"
  }
  payments {
    uuid id PK
    uuid order_id FK
    text provider_payment_id "UK con provider"
    enum status
    int amount_cents
  }
  enrollments {
    uuid id PK
    uuid student_id FK "UK con course_id"
    uuid course_id FK
    enum status "active | revoked"
    enum source "purchase | admin_grant"
    timestamptz expires_at
    timestamptz completed_at
  }
  lesson_progress {
    uuid id PK
    uuid student_id FK "UK con lesson_id"
    uuid lesson_id FK
    uuid course_id FK
    enum status "in_progress | completed"
    int last_position_seconds
    int max_position_seconds
  }
  students {
    uuid id PK
    text email UK
    text google_sub UK
    timestamptz activated_at
  }
  users {
    uuid id PK
    text email UK
    enum role "admin | editor"
  }
```

| Colección | Responsabilidad |
|---|---|
| `courses`, `modules`, `lessons` | El contenido. Títulos y temario públicos; cuerpo, video y PDFs solo para staff por la API. |
| `video-assets` | Video en Cloudflare: ID, estado y duración. Solo staff. |
| `lesson-resources` | PDFs (upload privado). Solo staff. |
| `media` | Imágenes públicas (solo imágenes). |
| `products` | Lo que se vende y qué cursos otorga. |
| `orders` | Intención de compra con snapshot. Solo la crea el servidor. |
| `payments` | Cada transacción del proveedor. Es la base de la idempotencia. |
| `enrollments` | **El acceso.** Única por (alumno, curso). |
| `lesson-progress` | Progreso por (alumno, lección). Solo lo escribe el servidor. |
| `students` | Alumnos: credenciales, Google vinculado, activación y último ingreso. |
| `users` | Staff, con rol. |

## 5. Supuestos vigentes

Se trabaja con estos supuestos hasta que el negocio defina otra cosa ([recap.md §3](recap.md#3-definiciones-pendientes-del-negocio)):

| Tema | Supuesto actual |
|---|---|
| Vigencia del acceso | De por vida (`expiresAt` vacío). Ya se soporta un vencimiento. |
| Niveles correlativos | No: cualquier nivel se compra por separado. |
| Upgrade a la Academia Completa | Precio completo; los niveles que ya tenía no se duplican. |
| Actualizaciones de contenido | Todos los inscriptos ven siempre la versión vigente. |
| Precios | Provisorios en el seed (ARS 1.000 / 1.500 / 2.000 / 3.500). |

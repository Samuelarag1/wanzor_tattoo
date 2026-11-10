# Flujos de negocio

> Cada flujo tiene un diagrama y las reglas que lo hacen seguro. Los nombres de entidades (`orders`, `enrollments`, `lesson_progress`…) son los de [data-model.md](data-model.md). Los de módulos de código (`features/checkout`, `requireStudent`…) son los de [project-structure.md](project-structure.md).

- [3.1 Registro y autenticación](#31-registro-y-autenticación)
- [3.2 Exploración e inscripción](#32-exploración-e-inscripción-a-cursos)
- [3.3 Reproducción de videos](#33-reproducción-de-videos)
- [3.4 Seguimiento del aprendizaje](#34-seguimiento-del-aprendizaje)
- [3.5 Administración de cursos](#35-administración-de-cursos)
- [3.6 Pagos y habilitación de acceso](#36-pagos-y-habilitación-de-acceso)

---

## 3.1 Registro y autenticación

**[Decidido, por requisito del cliente]** En el MVP **no hay registro abierto**: la cuenta del alumno nace cuando se aprueba su primer pago. Hay tres caminos hacia una sesión válida (activación, login y recuperación) y un cuarto, opcional, para el futuro.

```mermaid
flowchart TD
  start(["Persona en el sitio"]) --> q1{"¿Tiene cuenta?"}
  q1 -- "No" --> buy["Compra un producto<br/>checkout como invitado"]
  buy --> wh["El webhook confirma el pago<br/>y crea la cuenta del alumno"]
  wh --> mail["Email: Activá tu cuenta<br/>link con token de un solo uso"]
  mail --> setpw["/activar-cuenta<br/>define su contraseña"]
  setpw --> session(["Sesión válida<br/>cookie HTTP-only"])
  q1 -- "Sí" --> login["/login<br/>email + contraseña"]
  login --> ok{"¿Credenciales válidas?"}
  ok -- "Sí" --> session
  ok -- "No" --> fail["Mensaje genérico<br/>suma un intento fallido"]
  fail --> lock{"¿Superó el máximo<br/>de intentos?"}
  lock -- "Sí" --> locked["Cuenta bloqueada temporalmente"]
  lock -- "No" --> login
  login -- "Olvidé mi contraseña" --> forgot["/recuperar-contrasena"]
  forgot --> mail2["Email con link de reseteo<br/>siempre la misma respuesta, exista o no la cuenta"]
  mail2 --> setpw
  q1 -. "Futuro, si se define contenido gratuito" .-> reg["/registro<br/>con verificación de email"]
  reg -.-> session
```

### Activación de una cuenta creada por el pago

```mermaid
sequenceDiagram
  autonumber
  actor U as Alumno
  participant B as Navegador
  participant FL as fulfillOrder (servicio)
  participant P as Auth de Payload
  participant DB as PostgreSQL
  participant E as Resend

  Note over FL,DB: El webhook de pago aprobado ya creó al alumno<br/>con una contraseña aleatoria que nadie conoce
  FL->>P: forgotPassword(email, disableEmail = true)
  P->>DB: guarda el token de reseteo y su expiración
  P-->>FL: token
  FL->>E: email "Activá tu cuenta" con /activar-cuenta?token=…
  E-->>U: recibe el email
  U->>B: abre el link y elige una contraseña
  B->>P: Server Action activateAccount(token, contraseña)
  Note right of B: Validación con zod: largo mínimo y confirmación
  P->>DB: guarda el hash de la contraseña e invalida el token
  P->>DB: students.activated_at = ahora
  P-->>B: Set-Cookie payload-token (HttpOnly, Secure, SameSite=Lax)
  B->>B: redirect a /mi-academia
```

**Por qué así:** la activación reutiliza el mecanismo de "olvidé mi contraseña" de Payload. Eso trae tres ventajas:

1. No hay que construir otro sistema de tokens.
2. Si el email de activación se pierde, el alumno puede ir a "olvidé mi contraseña" y obtiene el mismo resultado.
3. El token prueba que el alumno controla ese email, así que no hace falta una verificación aparte.

### Login y validación de la sesión en cada request

```mermaid
sequenceDiagram
  autonumber
  participant B as Navegador
  participant SA as Server Action login
  participant P as Auth de Payload
  participant DB as PostgreSQL
  participant X as proxy.ts
  participant RSC as Server Component privado

  B->>SA: email + contraseña
  SA->>SA: validación zod y rate limit
  SA->>P: login en la colección students
  P->>DB: busca al alumno, compara el hash, cuenta intentos
  alt credenciales válidas
    P-->>SA: JWT firmado con PAYLOAD_SECRET
    SA-->>B: Set-Cookie HttpOnly + redirect al parámetro next
  else credenciales inválidas o cuenta bloqueada
    P-->>SA: error
    SA-->>B: "Email o contraseña incorrectos" (mensaje genérico)
  end
  B->>X: GET /mi-academia con la cookie
  X->>X: ¿hay cookie? Si no, redirect a /login?next=…
  X->>RSC: continúa
  RSC->>P: requireStudent() → payload.auth(headers)
  P->>P: verifica la firma y la expiración del JWT
  P->>DB: carga al alumno
  alt sesión válida
    RSC-->>B: HTML del aula
  else inválida o vencida
    RSC-->>B: redirect a /login
  end
```

**Reglas:**

- Los mensajes de error **nunca** revelan si un email existe (login y recuperación responden igual).
- Los tokens de activación y recuperación son de un solo uso y vencen. El de activación tiene que durar más, porque el alumno puede abrir el email días después **[Recomendado: 72 h]**.
- Logout: Server Action que borra la cookie. Cambiar la contraseña invalida las sesiones anteriores **[Recomendado]**.
- Si alguien compra con el email de una cuenta existente, no se crea otra cuenta: la inscripción se suma a la existente y el email dice "Ya tenés acceso" en lugar de "Activá tu cuenta".
- Si quien compra ya tiene sesión, la orden se asocia directamente a su cuenta y no se le pide el email.

---

## 3.2 Exploración e inscripción a cursos

```mermaid
flowchart TD
  A["Home · Instagram · anuncios"] --> B["/academia<br/>catálogo público y estático"]
  B --> C["/academia/slug<br/>detalle: copy, temario con títulos y precio"]
  C --> D{"¿Producto gratuito?<br/>precio = 0"}
  D -- "Sí · futuro" --> E{"¿Tiene sesión?"}
  E -- "No" --> E1["Login o registro"]
  E1 --> E
  E -- "Sí" --> F["Server Action enrollFree<br/>crea Enrollment con source = free"]
  D -- "No" --> G{"¿Ya tiene acceso a todos<br/>los cursos del producto?"}
  G -- "Sí" --> H["Mensaje: Ya tenés acceso<br/>link al aula"]
  G -- "No" --> I["/checkout/slug<br/>nombre + email, o los datos de la sesión"]
  I --> J["Server Action createCheckout<br/>Order pendiente + preferencia de Mercado Pago"]
  J --> K["Checkout Pro de Mercado Pago"]
  K --> L["Webhook: pago aprobado<br/>ver 3.6"]
  L --> M["Un Enrollment activo<br/>por cada curso del producto"]
  M --> N["Email de acceso o de activación"]
  F --> O(["Acceso al contenido · /mi-academia"])
  N --> O
  H --> O
```

**Reglas:**

- El catálogo y el detalle son públicos y **estáticos**: se regeneran cuando el admin publica cambios (hook `afterChange` → `revalidatePath`).
- El **temario público** muestra títulos, tipo y duración de las lecciones, pero nunca el contenido. Se arma con un servicio que selecciona **solo esos campos** (ver [security.md §4](security.md#4-riesgos-propios-de-payload)).
- El precio **siempre** sale de la base de datos en el servidor. Lo que el cliente envía se ignora.
- **Bundle con acceso parcial** (por ejemplo, ya tiene Principiante y compra la Academia Completa): el MVP cobra el precio completo y la inscripción existente queda como está **[A definir, N5]**.
- Los **cursos gratuitos** quedan modelados (`products.price_cents = 0`, `enrollments.source = free`) pero fuera del MVP **[A definir, N6]**.

### Ciclo de vida de una inscripción

```mermaid
stateDiagram-v2
  [*] --> active: pago aprobado · alta manual · curso gratuito
  active --> revoked: reembolso · contracargo · baja manual
  revoked --> active: nuevo pago aprobado · re-alta manual
  note right of active
    Además, el acceso exige que expires_at sea null
    o una fecha futura. El vencimiento se calcula al leer,
    no es un estado (ver data-model.md)
  end note
```

---

## 3.3 Reproducción de videos

Es el flujo más sensible: es **donde se protege el producto que se vende**.

```mermaid
sequenceDiagram
  autonumber
  actor S as Alumno
  participant B as Navegador
  participant RSC as Server Component de la lección
  participant AZ as Autorización · features/enrollment
  participant DB as PostgreSQL
  participant TK as Firma de tokens · lib/integrations/mux
  participant MUX as CDN de Mux
  participant RH as Route Handler /api/progress

  S->>B: abre /mi-academia/curso/leccion
  B->>RSC: GET con la cookie de sesión
  RSC->>RSC: 1-2 · requireStudent() valida el JWT (si falla, va a /login)
  RSC->>DB: lección publicada por slug, su curso y su video_asset
  RSC->>AZ: 3 · canAccessCourse(alumno, curso)
  AZ->>DB: ¿enrollment activo y vigente para (alumno, curso)?
  alt sin acceso
    AZ-->>RSC: denegado
    RSC-->>B: vista "curso bloqueado" con CTA de compra, sin playback_id
  else con acceso
    AZ-->>RSC: permitido
    RSC->>TK: 4-5 · firmar JWT (sub = playback_id, aud = v, exp = ahora + TTL)
    Note over TK: Firma local con la signing key de Mux (RS256).<br/>No hay llamada de red por reproducción.
    TK-->>RSC: tokens de video, miniatura y storyboard
    RSC->>DB: posición guardada para retomar
    RSC-->>B: HTML + props mínimas del player: playback_id, tokens, startTime
    B->>MUX: 6 · pide el manifiesto HLS con el token
    MUX->>MUX: valida firma, expiración y dominio permitido
    MUX-->>B: segmentos de video
    loop 7 · cada ~15 s, al pausar, al terminar y al cerrar la pestaña
      B->>RH: POST lessonId + posición
      RH->>RH: requireStudent() + canAccessCourse()
      RH->>DB: upsert de lesson_progress (ver 3.4)
    end
  end
```

> **Nota sobre "pedir autorización al proveedor" (paso 4 del pedido original):** con Mux (y con Cloudflare Stream) la autorización **no es una llamada de red por cada reproducción**. El proveedor nos da una *signing key* una sola vez, y con ella nuestro servidor firma un JWT por request. El CDN del proveedor valida esa firma. Es más rápido, más barato y no depende de la disponibilidad de su API en cada reproducción.

### Cómo se evita que alguien sin autorización acceda a los videos

Las defensas se apilan: si una falla, la siguiente sigue en pie.

| Capa | Medida | Contra qué protege |
|---|---|---|
| 1 | Los assets se crean **solo** con `playback_policy: signed`. La URL pública `stream.mux.com/<playback_id>.m3u8` responde **403** si no lleva token. | Alguien que obtuvo el `playback_id` |
| 2 | El token se firma **en el servidor, en cada request**, y **solo después** de verificar sesión e inscripción. La página es dinámica (`no-store`) y nunca se prerenderiza. | Acceso sin pago, caché compartida |
| 3 | **Vida corta del token** **[Recomendado: duración de la lección + 1 h, máx. 6 h]**. | Links compartidos o copiados |
| 4 | **Restricción de reproducción por dominio** (referrer permitido: `wanzortatt.com`). | Embeber el video en otro sitio con un token robado |
| 5 | La *signing key* vive solo en variables de entorno del servidor, en un módulo `server-only`. | Que alguien pueda falsificar tokens |
| 6 | El `playback_id` **no aparece** en páginas públicas, en el sitemap ni en la API REST de Payload: hay control de acceso a nivel de campo en `video_assets`. | Enumeración desde la API |
| 7 | Revocar una inscripción corta la emisión de tokens nuevos. Los ya emitidos vencen solos (por eso la vida corta). | Reembolsos y contracargos |
| 8 | Lecciones con `noindex` y `robots.txt` que excluye `/mi-academia`. | Indexación accidental |

**Lo que ninguna plataforma web puede impedir del todo:** que un alumno con acceso legítimo grabe la pantalla o preste su cuenta. Las mitigaciones posteriores al MVP, según lo que se observe, son la marca de agua dinámica con el email del alumno sobre el player, el límite de sesiones concurrentes y el DRM de Mux (Widevine/FairPlay) **[A definir, N11]**.

**PDFs:** siguen el mismo principio. Viven en un bucket **privado** de R2 y solo se entregan después de verificar la inscripción, ya sea a través del endpoint de archivos de Payload (que aplica el control de acceso de la colección) o con una URL prefirmada de pocos minutos.

---

## 3.4 Seguimiento del aprendizaje

### Reglas

| Concepto | Regla | Estado |
|---|---|---|
| Unidad de progreso | Un registro `lesson_progress` por cada par (alumno, lección), único. | **[Recomendado]** |
| Posición para retomar | `last_position_seconds`: el último valor reportado. | **[Recomendado]** |
| Avance real | `max_position_seconds`: el máximo alcanzado. Nunca retrocede. | **[Recomendado]** |
| Lección de video completada | `max_position_seconds ≥ 90 %` de la duración real del asset, **o** el evento `ended`, **o** que el alumno la marque a mano. | **[Recomendado]** |
| Lección de texto o PDF completada | El alumno la marca a mano (botón "Marcar como completada", que ya existe en la UI). | **[Recomendado]** |
| Duración de referencia | Sale de `video_assets.duration_seconds` (la informa Mux). **Nunca** se toma del cliente. | **[Recomendado]** |
| Persistencia de "completada" | Una vez completada, volver a ver la lección no la descompleta. El alumno sí puede desmarcarla a mano. | **[Recomendado]** |
| Porcentaje del curso | `floor(100 × completadas ∩ publicadas / publicadas)`. Se calcula **al leer**: no se guarda. | **[Recomendado]** ([ADR-013](architecture-decisions.md#adr-013)) |
| Curso completado | Al llegar al 100 % por primera vez se guarda `enrollments.completed_at` (insumo para certificados futuros). | **[Recomendado]** |
| "Continuar donde dejaste" | El `lesson_progress` más reciente del alumno. Si esa lección está completa, la siguiente en el orden del temario. | **[Recomendado]** |

> El umbral del 90 % mide "llegó casi al final", no "miró cada segundo": alguien podría adelantar el video hasta el final. Para el MVP (sin evaluación ni certificados) alcanza. Si los certificados se vuelven importantes, se puede sumar `watched_seconds`, que acumula solo los intervalos efectivamente reproducidos.

### Registro del progreso

```mermaid
sequenceDiagram
  autonumber
  participant PL as Player (Client Component)
  participant RH as Route Handler /api/progress
  participant LS as features/learning
  participant DB as PostgreSQL

  PL->>PL: escucha timeupdate y agrupa
  PL->>RH: POST lessonId + positionSeconds (cada ~15 s, pausa, ended, pagehide)
  RH->>RH: zod + requireStudent() + canAccessCourse()
  RH->>LS: recordProgress(alumno, lección, posición)
  LS->>DB: duración real desde video_assets
  LS->>DB: UPSERT lesson_progress ON CONFLICT (student_id, lesson_id)
  Note over LS,DB: last_position = posición<br/>max_position = GREATEST(max_position, posición)
  alt alcanza el 90 % y no estaba completada
    LS->>DB: status = completed, completed_at = ahora, completion_source = auto
    LS->>DB: recalcula el % del curso
    opt el curso llega al 100 % por primera vez
      LS->>DB: enrollments.completed_at = ahora
    end
  end
  RH-->>PL: 204 No Content
```

### Regla de completitud

```mermaid
flowchart TD
  ev["Evento de progreso"] --> kind{"Tipo de lección"}
  kind -- "video" --> v1["max_position = máximo entre el anterior y la posición"]
  v1 --> v2{"¿max_position ≥ 90 % de la duración<br/>o llegó el evento ended?"}
  v2 -- "Sí" --> done["completed"]
  v2 -- "No" --> prog["in_progress"]
  kind -- "texto o PDF" --> man{"¿El alumno marcó<br/>Completada?"}
  man -- "Sí" --> done
  man -- "No" --> prog
  btn["Botón Marcar como completada<br/>en cualquier tipo de lección"] --> done
```

### Cálculo del porcentaje (consulta ilustrativa)

```sql
-- Porcentaje de avance de un alumno en un curso.
-- Solo cuentan las lecciones publicadas y no archivadas: si se agrega
-- contenido nuevo, el porcentaje baja (es lo esperado).
SELECT
  count(*) FILTER (WHERE lp.status = 'completed') AS completadas,
  count(*)                                        AS publicadas
FROM lessons l
LEFT JOIN lesson_progress lp
  ON lp.lesson_id = l.id AND lp.student_id = $1
WHERE l.course_id = $2
  AND l._status = 'published'
  AND l.archived_at IS NULL;
```

**Volumen:** un alumno mirando video genera unas 4 escrituras por minuto. Con 100 alumnos simultáneos son unas 7 por segundo, algo que Postgres maneja sin esfuerzo. No hace falta cola ni caché.

---

## 3.5 Administración de cursos

```mermaid
sequenceDiagram
  autonumber
  actor A as Admin o Editor
  participant ADM as Payload /admin
  participant P as Payload · colecciones y hooks
  participant DB as PostgreSQL
  participant MUX as Mux
  participant WH as /api/webhooks/mux
  participant R2 as Cloudflare R2
  participant NX as Caché de páginas de Next.js

  A->>ADM: crea el curso en borrador: título, slug, copy de venta, portada
  ADM->>P: create courses con _status = draft
  P->>DB: INSERT
  A->>ADM: agrega módulos y los ordena
  A->>ADM: crea una lección: título, tipo y texto
  A->>ADM: elige el archivo de video
  ADM->>P: pide una URL de subida directa
  P->>MUX: crea la subida directa con playback_policy = signed
  MUX-->>P: upload_url + upload_id
  P->>DB: video_assets con status = waiting_upload
  ADM->>MUX: sube el archivo directo desde el navegador, sin pasar por Vercel
  MUX-->>WH: webhook video.asset.ready (firmado)
  WH->>WH: verifica mux-signature
  WH->>DB: video_assets → ready, playback_id, duración
  A->>ADM: adjunta PDFs a la lección
  ADM->>R2: subida directa con URL firmada
  A->>ADM: asocia el curso a uno o más productos y define el precio
  A->>ADM: Publicar
  P->>P: beforeChange valida que las lecciones publicadas tengan su video listo
  P->>DB: _status = published, con versión guardada
  P->>NX: afterChange → revalidatePath del catálogo y del detalle
```

**Reglas:**

- **Borradores:** todo se crea en borrador. Los alumnos solo ven contenido `published`. Payload guarda un historial de versiones y se puede volver a una anterior.
- **No se publica una lección de video si su `video_asset` no está en `ready`** (validación en el hook `beforeChange`).
- **Nada con progreso se borra:** las lecciones y cursos se **archivan** (`archived_at`). Así no se pierde el progreso de los alumnos y los porcentajes no se rompen. El borrado físico queda bloqueado por un hook si hay progreso o inscripciones.
- **Reemplazar un video** (por re-grabación) crea un `video_asset` nuevo, que se asocia a la misma lección. El progreso se conserva y el asset anterior se borra de Mux una vez confirmado el cambio.
- **Orden:** módulos y lecciones tienen `sort_order`. Payload 3 ofrece ordenamiento con arrastrar y soltar (`orderable`), que se evaluará en la Etapa 5.
- **Subidas grandes:** el video va directo del navegador a Mux y los PDFs directo a R2. Nunca pasan por una función de Vercel, que tiene un límite de tamaño de cuerpo de 4,5 MB.
- **Roles:** editores y admins editan contenido. Solo un admin ve alumnos, órdenes y pagos. Si un editor puede publicar está **[A definir, N14]**.

---

## 3.6 Pagos y habilitación de acceso

**Principio:** la vuelta del comprador desde Mercado Pago **no habilita nada**. El acceso se otorga solamente cuando nuestro servidor **consulta la API de Mercado Pago con nuestro Access Token** y confirma que el pago está aprobado, por el monto y en la moneda correctos, y para nuestra orden.

```mermaid
sequenceDiagram
  autonumber
  actor C as Comprador
  participant B as Navegador
  participant SA as Server Action createCheckout
  participant DB as PostgreSQL
  participant MP as Mercado Pago
  participant WH as /api/webhooks/mercadopago
  participant FL as fulfillOrder · idempotente
  participant E as Resend

  C->>B: completa nombre y email, acepta términos y confirma
  B->>SA: productSlug, nombre, email
  SA->>SA: zod + rate limit + ¿ya tiene todos los cursos?
  SA->>DB: precio vigente del producto (nunca el que manda el cliente)
  SA->>DB: INSERT orders con status = pending, monto y moneda congelados
  SA->>MP: crear preferencia: items, external_reference = order.id, notification_url, back_urls
  MP-->>SA: preference_id + init_point
  SA->>DB: guarda preference_id en la orden
  SA-->>B: redirect a init_point
  B->>MP: paga con tarjeta, dinero en cuenta o efectivo
  MP-->>B: redirect a /checkout/resultado con payment_id, status y external_reference
  Note over B: Estos parámetros NO habilitan nada.<br/>La página lee el estado de la orden en la DB.
  MP->>WH: POST type = payment, data.id, con headers x-signature y x-request-id
  WH->>WH: valida la firma: HMAC-SHA256 del manifest id, request-id y ts
  WH->>DB: guarda el evento en webhook_events
  WH->>MP: GET /v1/payments/:id con el Access Token
  MP-->>WH: estado real, monto, moneda, external_reference
  WH->>FL: procesar(pago)
  FL->>DB: BEGIN
  FL->>DB: UPSERT payments por (provider, provider_payment_id)
  FL->>FL: valida que monto, moneda y orden coincidan
  alt approved y la orden todavía no se cumplió
    FL->>DB: UPDATE orders SET status = paid WHERE id = … AND status <> paid
    FL->>DB: busca o crea al alumno por email
    FL->>DB: UPSERT enrollments (student, course) para cada curso del producto
  else approved pero la orden ya estaba pagada
    FL->>DB: segundo cobro: orden marcada needs_review para reembolso manual
  else rejected o cancelled
    FL->>DB: orders.status = failed, solo si no estaba paid
  else refunded o charged_back
    FL->>DB: orders.status = refunded, enrollments → revoked
  else pending o in_process
    FL->>DB: sin cambios de acceso
  end
  FL->>DB: COMMIT
  WH-->>MP: 200 OK (ante cualquier error antes de esto, Mercado Pago reintenta)
  FL->>E: email de acceso o de activación, después del commit
  B->>B: /checkout/resultado muestra Listo o Procesando según la orden
```

### Estados de una orden

```mermaid
stateDiagram-v2
  [*] --> pending: createCheckout
  pending --> paid: pago aprobado
  pending --> failed: rechazado o cancelado
  pending --> expired: sin pago tras 48 h
  failed --> paid: nuevo intento aprobado
  paid --> refunded: reembolso o contracargo
  paid --> needs_review: segundo pago aprobado para la misma orden
  needs_review --> paid: reembolso manual del duplicado
  refunded --> [*]
  expired --> [*]
```

### Garantías de idempotencia y casos borde

| Caso | Qué pasa | Por qué no rompe nada |
|---|---|---|
| El mismo webhook llega varias veces | Se procesa de nuevo y no cambia nada | `payments` es único por (provider, provider_payment_id). El `UPDATE` condicional de la orden solo "gana" una vez y `enrollments` es único por (student, course). |
| El webhook y la conciliación de la página de resultado corren a la vez | Ambos llaman al mismo `fulfillOrder` | Lo mismo: transacción y restricciones únicas. |
| El webhook llega tarde o no llega | La página `/checkout/resultado` muestra "Procesando" y, si la orden sigue pendiente y hay `payment_id`, el servidor **consulta ese pago en la API de Mercado Pago** y ejecuta `fulfillOrder` | Es seguro porque el dato viene de Mercado Pago, no del navegador. **[Posterior]** Un cron concilia las órdenes pendientes cada hora. |
| Firma de webhook inválida | 401. Se registra en `webhook_events` y no se procesa. | Aun si la firma se pudiera falsificar, el estado se consulta igual en la API con nuestro token. |
| Alguien manipula el monto en el navegador | Sin efecto | El monto sale de la DB al crear la orden y se compara con el pago real. |
| Pago en efectivo (Rapipago / Pago Fácil) | Queda `pending` durante días y se aprueba después | El webhook de aprobación llega más tarde y se cumple igual. La orden **no** vence mientras el pago siga pendiente. |
| El comprador se equivoca de email | Paga, pero el email de acceso llega a otra casilla | El admin corrige el email de la orden y reenvía el acceso desde `/gestion` **[MVP]**. |
| Compra un producto que ya tiene completo | Se bloquea en el checkout | Validación `¿ya tiene todos los cursos?` en `createCheckout`. |
| El envío de email falla | El acceso **igual** queda otorgado | El email se envía después del commit. `orders.access_email_sent_at` queda en null y se puede reintentar. |

### Detalles de la integración con Mercado Pago **[Recomendado]**

- **Checkout Pro** (redirección al checkout de Mercado Pago): ningún dato de tarjeta pasa por nuestro servidor (fuera de alcance PCI), y las cuotas y los medios de pago vienen resueltos.
- `external_reference` = `orders.id` (UUID, no adivinable). `notification_url` va por preferencia, con la URL del entorno. Las `back_urls` apuntan a `/checkout/resultado` y se usa `auto_return = approved`.
- Hay que configurar el secreto de firma del webhook en el panel de Mercado Pago y guardarlo en `MP_WEBHOOK_SECRET`.
- `binary_mode` (solo aprobado o rechazado, sin pendientes) simplifica el flujo pero **excluye el pago en efectivo**. Es decisión de negocio **[A definir, N9]**.
- **Stripe a futuro:** misma tabla `payments` con `provider = stripe`, un Route Handler `/api/webhooks/stripe` y el mismo `fulfillOrder`. No hace falta tocar el modelo. Ver [ADR-009](architecture-decisions.md#adr-009).

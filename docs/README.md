# Documentación técnica · Academia Wanzor Tatt

> Propuesta arquitectónica v1 · 2026-11-09.
> **Actualización 2026-11-10: implementación iniciada.** El happy path del alumno funciona de punta a punta en local. Ver [desarrollo-local.md](desarrollo-local.md) y los ADR 018–022 en [architecture-decisions.md](architecture-decisions.md).

## Estado de implementación (2026-11-10)

| Área | Estado |
|---|---|
| Base de datos (Postgres + migraciones + seed, IDs UUID) | ✅ Local con Docker · Neon pendiente |
| Modelo: cursos, módulos, lecciones, videos, PDFs, productos, órdenes, pagos, inscripciones, progreso | ✅ |
| Login con email y contraseña, activación de cuenta, recuperar contraseña, logout | ✅ |
| Login con Google OAuth 2.0 | ✅ Código listo · falta crear el cliente OAuth para probarlo |
| Checkout como invitado → cumplimiento idempotente → email de acceso | ✅ Con simulador de pagos · Mercado Pago pendiente |
| Aula: panel, curso, lección, progreso automático (90 %) y manual | ✅ |
| Video protegido con Cloudflare Stream (URL firmada, sin descarga) | ✅ Código listo · reproductor simulado hasta tener la cuenta |
| PDFs de solo lectura con marca de agua, sin descarga | ✅ |
| Disuasivos de copia, impresión y atajos de consola | ✅ (limitaciones en [ADR-021](architecture-decisions.md#adr-021)) |
| Panel `/admin` en español | ✅ |
| Catálogo público desde la base, `/gestion` real, Mercado Pago, R2, deploy | ⏳ Próximos pasos |

## Cómo leerla

| # | Documento | Para entender… |
|---|---|---|
| 1 | [current-state-audit.md](current-state-audit.md) | Qué hay hoy en el repositorio y qué hay que cambiar |
| 2 | [architecture-overview.md](architecture-overview.md) | La visión general, el stack, los supuestos y las preguntas abiertas al negocio |
| 3 | [system-diagram.md](system-diagram.md) | Cómo se conectan los componentes y qué hace cada uno |
| 4 | [business-flows.md](business-flows.md) | Registro, compra, reproducción, progreso, administración y pagos, paso a paso |
| 5 | [data-model.md](data-model.md) | Las entidades, sus relaciones y el diagrama ER |
| 6 | [project-structure.md](project-structure.md) | Dónde va cada cosa en el código de Next.js |
| 7 | [security.md](security.md) | Cómo se protege el contenido, los pagos y los datos |
| 8 | [implementation-roadmap.md](implementation-roadmap.md) | Qué construir primero, en qué orden y cómo saber que está terminado |
| 9 | [architecture-decisions.md](architecture-decisions.md) | Por qué se eligió cada tecnología y qué se descartó |
| 10 | [desarrollo-local.md](desarrollo-local.md) | Cómo levantar el proyecto, probar el happy path y conectar los servicios reales |

**Etiquetas usadas en toda la documentación:** **[Decidido]** ya tomada · **[Recomendado]** propuesta pendiente de validación · **[A definir]** requiere información del negocio.

**Para ver los diagramas:** se ven directamente en GitHub. En VS Code hace falta la extensión *Markdown Preview Mermaid Support*, porque la vista previa nativa no muestra Mermaid.

---

## Resumen ejecutivo

### Dónde estamos

El frontend de la Academia está **prácticamente terminado como demo**: catálogo, checkout, aula, reproductor y panel funcionan con datos de ejemplo. El backend está en **esqueleto**: Payload CMS 3 está integrado con 8 colecciones, pero nunca se conectó a una base de datos. El trabajo que falta es **conectar**, no rediseñar.

### Decisiones arquitectónicas recomendadas

1. **Una sola aplicación Next.js** (frontend y backend) en Vercel. Sin NestJS ni microservicios. *(Aceptada)*
2. **Payload CMS como capa de datos, autenticación y administración, en lugar de Prisma + Auth.js.** Ya está en el repo y trae resueltos el login, la recuperación de contraseña, el control de acceso y, sobre todo, **un panel de administración completo** que con Prisma + Auth.js habría que construir. Sumar Prisma dejaría dos ORMs sobre las mismas tablas. *(Aceptada · [ADR-002](architecture-decisions.md#adr-002))*
3. **PostgreSQL en Neon**, en São Paulo, con IDs **UUID** (hay que decidirlo antes de la primera migración). *(Propuesta)*
4. **El acceso se decide solo por la inscripción (`enrollments`)**, separada de órdenes y pagos, con restricciones únicas que hacen imposibles los duplicados. *(Propuesta · requiere refactorizar `orders`)*
5. **Cloudflare Stream** para video: URLs firmadas de vida corta, que se emiten solo después de verificar la inscripción en el servidor, restringidas a nuestro dominio y sin descarga. *(Aceptada por el negocio · [ADR-018](architecture-decisions.md#adr-018), reemplaza la propuesta de Mux)*
6. **Mercado Pago Checkout Pro**, con el webhook verificado por firma **y consultado contra la API** como única fuente de verdad. La vuelta del comprador no habilita nada. Stripe queda como extensión. *(Aceptada)*
7. **Checkout como invitado:** la cuenta nace con el pago aprobado y se activa por email, como pidió el cliente. *(Aceptada)*
8. **Cloudflare R2 (bucket privado)** para PDFs pagos e imágenes. **Resend** para emails. *(R2 propuesta · Resend aceptada)*
9. **Edición en el `/admin` de Payload**, y `/gestion` (el diseño ya existente) solo para métricas. *(Propuesta)*
10. **Sin colas ni workers:** la robustez sale de la idempotencia, los reintentos del proveedor y la conciliación. *(Aceptada)*

### Cuestiones pendientes de definición

**Bloquean el lanzamiento:**
- Precios de los 3 niveles y de la Academia Completa, y la moneda (ARS / USD).
- Términos y condiciones, política de privacidad y política de reembolsos.

**Necesarias antes de la etapa correspondiente** (se trabaja con un supuesto mientras tanto):
- Vigencia del acceso (supuesto: de por vida).
- Si los niveles son correlativos (supuesto: no).
- Precio de upgrade al bundle (supuesto: precio completo).
- Pagos en efectivo y cuotas (supuesto: medios por defecto de Mercado Pago).
- Si un editor puede publicar (supuesto: sí).

**Para después del MVP:** certificados, lección de muestra o registro abierto, límite de dispositivos, facturación (ARCA) y ediciones de curso.

**Técnicas:**
- ~~Proveedor de video~~ → Cloudflare Stream (decidido).
- ~~IDs UUID~~ y ~~`levels` → `courses`~~ → implementados en la primera migración.
- R2 frente a Vercel Blob → sigue abierto (hoy, disco local en desarrollo).

El detalle está en [architecture-overview.md §9](architecture-overview.md#9-cuestiones-pendientes-de-definición-negocio).

### Orden sugerido para empezar

1. **Etapa 0:** cerrar precios y moneda, validar los ADR propuestos y crear las cuentas (Neon, Mercado Pago, Mux, Cloudflare, Resend, Vercel Pro, Sentry).
2. **Etapa 1 · Fundamentos:** `.env` en `.gitignore`, sacar `ignoreBuildErrors`, validar las variables de entorno, ESLint y CI.
3. **Etapa 2 · Base de datos:** refactorizar las colecciones según el modelo, hacer la primera migración y cargar el seed desde los datos de la demo.
4. A partir de ahí avanzan **dos caminos en paralelo**:
   - **Cobrar y dar acceso** (camino crítico): Auth → Inscripciones → Pagos.
   - **Contenido:** Admin de cursos → Lecciones → Video → Reproductor. Apenas está listo, el cliente puede **empezar a cargar videos** en staging.
5. Cierran el **dashboard del alumno**, la versión mínima del panel admin y el **endurecimiento y lanzamiento**.

Etapas, dependencias y criterios de aceptación: [implementation-roadmap.md](implementation-roadmap.md).

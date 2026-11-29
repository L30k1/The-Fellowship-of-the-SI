# Fellowship · SI

Fellowship es una aplicación de gestión de proyectos para equipos empresariales y académicos. Reúne objetivos, personas, actividades, conversaciones y evidencias, con apoyo de la Super Inteligencia (SI) para planificar el trabajo y revisar entregas.

## Estado actual

**El inicio de sesión con Clerk ya está operativo.** La aplicación utiliza Clerk para el acceso y las sesiones, y Supabase para la base de datos, los archivos privados y las actualizaciones en vivo.

El proyecto incluye navegación por secciones, gestión de equipos e invitaciones, tablero de actividades, evidencias, revisiones humanas y herramientas de SI con Gemini. Las mejoras recientes reducen las consultas repetidas al navegar y las recargas mientras se espera una respuesta de la SI.

Las cuentas anteriores de Supabase Auth no se importan ni se vinculan por correo. El acceso actual utiliza cuentas de Clerk.

## Cómo usar la aplicación

1. Entra desde **Cuenta** e inicia sesión con Clerk. Si todavía no tienes una cuenta, utiliza **Registrarse** y completa la verificación que solicite Clerk.
2. Completa **Mi perfil** con tu nombre, formación, habilidades y roles habituales.
3. En **Mis proyectos**, abre un proyecto existente o selecciona **Nuevo proyecto** para definir su nombre, entorno y objetivo.
4. Desde **Equipo**, el líder puede generar invitaciones y compartir sus enlaces. La persona invitada debe aceptar con el correo principal verificado al que se dirigió la invitación.
5. En **Plan con SI**, prepara las actividades y revisa las propuestas antes de aprobarlas.
6. Usa **Actividades** para registrar avances, atender bloqueos, adjuntar evidencias y enviar entregas a revisión.

### Secciones de cada proyecto

El menú indica la sección activa. En escritorio aparece como una barra lateral; en pantallas pequeñas se convierte en una barra horizontal desplazable.

| Sección | Qué encontrarás |
| --- | --- |
| **Resumen** | Objetivo, indicadores del trabajo y guía del siguiente paso. |
| **Actividades** | Tablero con responsables, avances, fechas y estados. |
| **Plan con SI** | Planificación, asignaciones sugeridas, resúmenes y propuestas para revisar. |
| **Equipo** | Personas, capacidades, roles, invitaciones y configuración de aprobación final. |
| **Conversación** | Mensajes generales y acuerdos del proyecto. |
| **Historial** | Cambios, revisiones y decisiones registrados. |

El detalle de cada actividad también está separado en **Entrega**, **Seguimiento**, **SI de la actividad**, **Conversación** e **Historial**. El formulario de creación de proyectos tiene su propia página en `/proyectos/nuevo`.

### Roles y permisos

| Rol | Responsabilidades |
| --- | --- |
| **Líder** | Define actividades, invita al equipo, administra roles, aprueba propuestas y revisa entregas. |
| **Supervisor** | Supervisa el trabajo y realiza la aprobación final cuando el proyecto la requiere. |
| **Integrante** | Ejecuta actividades, comunica avances y bloqueos y presenta evidencias. |

Los roles pertenecen a cada proyecto. La aplicación comprueba la sesión y PostgreSQL aplica permisos por registro para limitar el acceso a sus integrantes.

### Entregas y evidencias

Cada actividad incluye responsable, fecha, horas estimadas, criterios de aceptación y evidencias requeridas. El tablero distingue actividades pendientes, en desarrollo, bloqueadas y terminadas.

Las evidencias admiten enlaces HTTPS y archivos JPG, PNG, WebP, PDF o TXT de hasta **10 MB por archivo**. Los archivos se guardan en un bucket privado y sus descargas requieren acceso al proyecto.

Enviar una entrega inicia la revisión de la SI. Después interviene el líder y, si corresponde, el supervisor. Las observaciones permiten solicitar cambios y reenviar otra versión. Una actividad solo se considera terminada después de las aprobaciones necesarias. Las versiones y las operaciones transaccionales evitan sobrescribir cambios o aprobar una entrega desactualizada.

## Super Inteligencia

La SI utiliza Gemini para:

- Proponer actividades con responsables, fechas, tiempos, criterios y evidencias.
- Sugerir asignaciones según las capacidades y la carga visible del equipo.
- Resumir avances, decisiones y bloqueos.
- Analizar acuerdos del chat y proponer cambios con referencias a sus mensajes de origen.
- Recomendar acciones ante un bloqueo.
- Comparar el contenido de las evidencias adjuntas con los requisitos de una entrega.

Las propuestas se conservan para revisarlas. El líder puede ajustar las actividades antes de aprobar el plan; los cambios no se aplican automáticamente. La aprobación humana sigue siendo obligatoria para completar entregas.

El contexto general comprende hasta 30 actividades, 30 perfiles y 40 mensajes recientes. La actividad específica y las últimas indicaciones del líder conservan su contenido completo. Los enlaces externos de evidencias no se descargan automáticamente.

### Rendimiento y seguimiento

La navegación reutiliza la identidad ya vinculada y evita consultar la API de Clerk y escribir los mismos datos en cada solicitud. La sesión y los permisos se siguen comprobando en cada operación. El correo se actualiza de forma periódica y se verifica de nuevo al aceptar una invitación.

Las consultas independientes se ejecutan en paralelo y las secciones muestran estados de carga. Mientras trabaja la SI, la interfaz consulta una respuesta pequeña de estado cada cuatro segundos, solo con la pestaña visible, y refresca el contenido cuando cambia ese estado. La recuperación de trabajos pendientes está separada del sondeo y los fallos requieren un reintento explícito.

Los modelos Gemini 4 compatibles usan razonamiento ligero para planes, asignaciones, resúmenes y ayuda con bloqueos. Las revisiones y auditorías conservan su configuración. Los límites de salida y la validación de las respuestas se mantienen. El tiempo final depende también del proveedor y del alojamiento.

## Desarrollo local

### Requisitos

- Node.js **22.12.0 o posterior**.
- **pnpm 11.25.0**, según `package.json`.
- Una aplicación de Clerk y un proyecto de Supabase con la integración nativa de Clerk configurada.

Desde la raíz del repositorio:

```powershell
pnpm install --frozen-lockfile
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Completa las variables de `.env.local` sin sustituir valores existentes que ya funcionen:

| Variable | Uso |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clave pública de Clerk. |
| `CLERK_SECRET_KEY` | Clave de Clerk exclusiva del servidor. |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clave pública de Supabase. |
| `SUPABASE_SECRET_KEY` | Sincronización de identidades y limpieza de cuentas desde el servidor; también necesaria sin SI. |
| `SI_API_KEY` | Credencial del proveedor para activar las funciones de SI. |
| `SI_MODEL` | Modelo de Gemini; valor predeterminado: `gemini-4-hydrogen`. |
| `CLERK_ISSUER_URL` | Emisor de la instancia de Clerk utilizada por el webhook. |
| `CLERK_WEBHOOK_SIGNING_SECRET` | Verificación de los eventos enviados al webhook de Clerk. |

`.env.example` incluye las rutas de acceso `/sign-in` y registro `/sign-up` y sus destinos predeterminados. `.env.local` está excluido de Git; las claves secretas se utilizan únicamente en el servidor.

### Base de datos y autenticación

Para una base nueva, aplica las **siete migraciones** de `supabase/migrations` en este orden. En una base existente, ejecuta únicamente las que falten:

1. `202611280001_foundation.sql`
2. `202611280002_project_team.sql`
3. `202611280003_execution.sql`
4. `202611280004_si.sql`
5. `202611280005_account_deletion.sql`
6. `20261129025702_clerk_auth.sql`
7. `20261129041807_navigation_performance.sql`

Supabase debe confiar en la misma instancia de Clerk que usa la aplicación, y sus tokens deben incluir `role: authenticated`. La configuración detallada está en [Clerk y Supabase](docs/clerk-setup.md). El archivo `config/clerk-supabase.json` contiene el ajuste del claim; `supabase/config.jsonc` declara la integración para el stack local.

Después inicia el servidor:

```powershell
pnpm dev
```

Abre [http://localhost:3000](http://localhost:3000). Si ese puerto está ocupado, utiliza la URL que muestre la terminal.

### Comprobaciones

```powershell
pnpm typecheck
pnpm test
pnpm build
```

Las pruebas cubren validación, permisos, aislamiento entre cuentas, invitaciones, identidades de Clerk, entregas, archivos, borrado de cuentas y respuestas de la SI. Parte de la suite ejecuta las migraciones en PostgreSQL local mediante PGlite. Las pruebas del proveedor usan respuestas simuladas y no realizan llamadas facturables.

La comprobación conectada de registro, invitaciones, Storage, Realtime y webhooks se realiza con las cuentas y servicios configurados.

## Despliegue en Render

`render.yaml` define un servicio web Node.js. Configura sus variables de entorno con las claves de las instancias correspondientes de Clerk y Supabase; los valores de `.env.local` no se transfieren automáticamente a Render.

Aplica las migraciones que falten y despliega el código correspondiente. Los cambios de claves públicas requieren una compilación nueva. Para un entorno de producción, configura también la instancia y el dominio de producción de Clerk y registra ese emisor en Supabase.

Consulta [Desplegar en Render](docs/render-deploy.md) y [Configuración de SI](docs/si-setup.md).

## Borrado de cuenta

**Mi perfil** y **Cuenta** permiten solicitar el borrado mediante una confirmación explícita. Se eliminan la cuenta, el perfil y los proyectos donde esa persona sea la única integrante. En proyectos compartidos se conserva el historial sin su perfil, las actividades quedan sin responsable y el liderazgo se transfiere cuando corresponde.

Si desaparece el último supervisor, el líder asume la aprobación final y las entregas pendientes que lo requerían vuelven a preparación para una nueva revisión. El webhook firmado `user.deleted`, en `/api/webhooks/clerk`, permite limpiar los datos cuando la cuenta se elimina directamente desde Clerk; requiere su endpoint y secreto configurados.

## Tecnología y documentación

La aplicación utiliza **Next.js 16**, **React 19**, **TypeScript**, **Clerk**, **Supabase** y **Zod**. PostgreSQL aplica las reglas de acceso y las operaciones transaccionales; Supabase Storage conserva las evidencias privadas y Realtime notifica cambios.

- [Arquitectura](docs/architecture.md)
- [Clerk y Supabase](docs/clerk-setup.md)
- [Conexión de Supabase](docs/setup-supabase.md)
- [Equipos e invitaciones](docs/team-setup.md)
- [Ejecución y entregas](docs/execution-setup.md)
- [Configuración de SI](docs/si-setup.md)
- [Despliegue en Render](docs/render-deploy.md)

Entre las mejoras pendientes están las notificaciones, la búsqueda y paginación de conversaciones y un trabajador dedicado si el volumen de SI lo requiere.

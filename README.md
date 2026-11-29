# Fellowship · SI

Plataforma de proyectos para equipos empresariales y académicos. Incluye perfiles, proyectos, equipos, tablero, evidencias privadas, conversaciones e historial con permisos por membresía.

## Acceder a la plataforma

Fellowship se utiliza desde su **dirección HTTPS pública en Render**. Abre el enlace del servicio publicado y selecciona **Cuenta**.

### Cuenta existente

La cuenta `leokike.kong@gmail.com` ya está creada y su correo está confirmado.

1. Introduce ese correo y la contraseña de la cuenta.
2. Pulsa **Iniciar sesión**.
3. Abre **Proyectos** para continuar o **Mi perfil** para consultar tus datos.

Para esta cuenta no hace falta pulsar **Crear cuenta** ni **Reenviar confirmación**.

### Registrar otra cuenta

1. En la dirección pública, abre **Cuenta**.
2. Escribe tu correo y una contraseña de al menos 8 caracteres.
3. Pulsa **Crear cuenta**.
4. Si se solicita confirmar el correo, abre el mensaje recibido y completa la confirmación. Después vuelve a la plataforma e inicia sesión.

### Límite de correos de confirmación

Si aparece un aviso de límite de correos o el error `over_email_send_rate_limit` (429), Supabase alcanzó su límite de envío de mensajes de confirmación. Este aviso no indica que se haya llenado el almacenamiento del servidor.

- Si tu cuenta ya está confirmada, utiliza **Iniciar sesión**.
- Si esperas una confirmación, revisa tu bandeja de entrada y correo no deseado. Evita solicitar repetidamente nuevos mensajes.
- Para habilitar el envío de confirmaciones a los usuarios de la plataforma, el administrador debe configurar un [proveedor SMTP en Supabase](https://supabase.com/docs/guides/auth/auth-smtp) y revisar sus [límites de autenticación](https://supabase.com/docs/guides/auth/rate-limits).

## Configuración del servicio publicado

1. Configura en **Render → Environment** las variables `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
2. En Supabase aplica las cinco migraciones de `supabase/migrations` en orden numérico. Cada migración se aplica una sola vez; la quinta habilita el borrado de cuentas.
3. En **Supabase → Authentication → URL Configuration**, establece **Site URL** con la dirección HTTPS real de Render y configura las redirecciones según la [guía de confirmación de correo](docs/email-confirmation.md).
4. Configura el proveedor SMTP para los mensajes de registro y confirmación.
5. Publica los cambios en GitHub y despliega la versión actual en Render.
6. Comprueba el acceso, el perfil y los proyectos desde la dirección pública.

Las claves secretas se guardan únicamente en el servidor. Para usar un dominio propio, configura `APP_URL` con su origen HTTPS; Render proporciona su dirección mediante `RENDER_EXTERNAL_URL`.

## Comprobaciones

```powershell
pnpm test
pnpm typecheck
pnpm build
```

Las pruebas incluyen PostgreSQL temporal en memoria con PGlite. Ejecutan las migraciones reales y verifican las políticas, privilegios, invitaciones y reglas de aprobación. La identidad de Supabase se simula únicamente en esa base temporal; no se usan credenciales ni datos del proyecto remoto.

Comprueba persistencia creando una cuenta, guardando el perfil, creando un proyecto y recargando la página. Verifica el flujo con dos cuentas según `docs/architecture.md`. En una instancia de desarrollo puedes ejecutar `supabase/tests/access-control.sql` para comprobar las políticas originales; el script revierte sus datos al terminar.

Para probar el equipo, sigue [la guía de invitaciones](docs/team-setup.md). Para activar el tablero y los entregables, sigue [la guía de ejecución](docs/execution-setup.md).

## Alcance

Implementado: registro, acceso, cierre y renovación de sesión, perfil editable, listado y creación transaccional de proyectos. El líder genera invitaciones ligadas a un correo, puede revocarlas, cambia roles de integrante o supervisor y configura la aprobación final. Las operaciones generan eventos en la base. Las invitaciones se comparten manualmente; la aplicación no envía correos de invitación.

El líder crea, asigna y edita tareas con plazos, estimación de horas, criterios de aceptación y evidencias requeridas. El responsable o el líder reporta avances y bloqueos, adjunta enlaces o archivos y envía la entrega. Hay conversación general y por tarea, historial de eventos y actualización por Realtime. Los archivos JPG, PNG, WebP, PDF y TXT se guardan en un bucket privado, con un máximo de 10 MB por archivo.

Las entregas pasan por revisión de la SI, del líder y, cuando corresponde, del supervisor. La integración de SI utiliza Gemini de Google y se ejecuta en Render con solicitudes persistentes: planificación ajustable antes de aprobar, sugerencias de asignación, resúmenes, análisis de acuerdos, propuestas con mensajes de origen, recomendaciones de desbloqueo y revisión de archivos privados. Requiere configurar `SI_API_KEY`, `SI_MODEL` y `SUPABASE_SECRET_KEY` únicamente en el servidor. Sigue [la guía de activación de SI](docs/si-setup.md). Sin credenciales, las entregas permanecen pendientes y no se simulan aprobaciones.

Pendiente: solicitudes de permisos, transferencia manual de liderazgo, salida de integrantes, edición general del proyecto, paginación de conversaciones y notificaciones. La autenticación continúa con Supabase Auth.

Consulta `docs/architecture.md` para estructura y comprobaciones de permisos.

## Recorrido del líder

El proyecto muestra una guía con el siguiente paso según el estado real: preparar actividades con SI, revisar su propuesta, incorporar personas, distribuir trabajo o atender revisiones y bloqueos. **Actividades con SI** recoge requisitos y dudas del líder antes de proponer el plan. **Añadir personas** abre la página del equipo y permite generar hasta 10 invitaciones por lote, con roles individuales y resultados separados. Estas mejoras utilizan las cuatro migraciones existentes; basta con desplegar el código actualizado.

## Publicar en Render

El repositorio incluye `render.yaml` y `.node-version`. Sigue [la guía de despliegue](docs/render-deploy.md) para crear el Web Service, configurar las dos variables de Supabase y actualizar la URL de autenticación. Los cambios deben estar subidos a GitHub antes del despliegue.

## Borrar una cuenta

La opción está en **Mi perfil → Borrar cuenta** y exige escribir `BORRAR MI CUENTA`. Antes de usarla, aplica `supabase/migrations/202611280005_account_deletion.sql` después de las cuatro migraciones anteriores y despliega el código actualizado.

El borrado elimina la cuenta de acceso, sus sesiones y el perfil. También elimina los proyectos donde esa persona sea el único integrante. Los proyectos compartidos y sus aportaciones se conservan; las referencias al perfil se retiran y las actividades quedan sin responsable. Si era líder, el liderazgo pasa a otro integrante, preferentemente uno que no sea supervisor. Los requisitos de aprobación de supervisor se mantienen: el nuevo líder deberá incorporar un supervisor si ya no queda ninguno.

Los archivos compartidos conservan su contenido y su ruta, y su propiedad pasa al integrante que continúa. Los demás archivos de la cuenta se eliminan mediante la API de Storage; esto requiere `SUPABASE_SECRET_KEY` solo en el servidor. Si el borrado de archivos se interrumpe, la cuenta permanece activa y se puede reintentar; algunos archivos individuales pueden haberse retirado ya. No se elimina ninguna cuenta por instalar esta función ni por ejecutar las migraciones.

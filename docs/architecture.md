# Arquitectura · Proyectos, equipos y ejecución

Aplicación modular Next.js con App Router y TypeScript. PostgreSQL en Supabase almacena los datos. Clerk gestiona las sesiones. Sus tokens se envían a Supabase mediante la integración nativa de autenticación externa. Un vínculo de issuer y subject con un UUID interno identifica a la persona en las políticas y funciones. Las acciones de servidor validan entradas y comprueban la sesión; PostgreSQL aplica políticas por registro como segunda barrera.

## Estructura

- `src/app`: rutas, formularios y acciones de servidor.
- `src/lib`: configuración, sesión y cliente de Supabase exclusivo del servidor.
- `src/modules/projects`: reglas y validaciones de dominio.
- `src/modules/team`: validaciones y acceso a datos del equipo.
- `src/modules/tasks`: validación, acceso a datos y estados de ejecución.
- `src/modules/si`: configuración exclusiva del servidor, transporte remoto, validación de respuestas y procesamiento de solicitudes.
- `supabase/migrations`: esquema versionado, privilegios, políticas y operaciones transaccionales.
- `tests`: reglas de aprobación y validación.

## Responsabilidades y alcance

Líder: dirige y aprueba el trabajo. Supervisor: supervisa y puede asumir la aceptación final. Integrante: ejecuta actividades. Los roles pertenecen al proyecto.

La creación del proyecto incorpora al autor como líder mediante una operación atómica. No se exponen escrituras directas sobre membresías, eventos, invitaciones ni modo de aprobación. Las funciones de PostgreSQL obtienen al actor de `current_app_user_id()`, que resuelve el token verificado de Clerk, y comprueban que sea líder antes de gestionar el equipo. El rol del líder no se transfiere desde estas funciones.

Las invitaciones se ligan al correo normalizado y al rol de destino. Vencen en siete días, pueden revocarse y solo las acepta una cuenta con ese correo confirmado. El token se muestra una vez al líder; en la base se conserva únicamente su hash SHA-256. El hash tampoco está incluido en los privilegios de lectura de la API. Los eventos no contienen tokens. La aceptación es transaccional y repetirla desde la misma cuenta no duplica membresías ni eventos.

Todas las mutaciones del equipo bloquean primero la fila del proyecto para serializar cambios concurrentes. La aprobación final de supervisor exige al menos un supervisor que ya se haya incorporado; no se permite degradar al último mientras siga vigente ese modo.

Los integrantes pueden leer los perfiles de quienes comparten un proyecto con ellos. La edición sigue limitada al propietario del perfil. La lista de invitaciones pendientes solo es visible para el líder.

La ruta de acceso conserva el destino de una invitación al registrarse, iniciar o cerrar sesión. El retorno se restringe a rutas locales con tokens válidos. La aceptación requiere una acción explícita de la persona invitada; abrir el enlace no la incorpora automáticamente.

El campo organización del perfil es descriptivo. Las organizaciones con membresías y administración propias todavía no están implementadas. Actualmente el aislamiento se aplica por proyecto.

Flujo implementado: registro o acceso → editar perfil → crear proyecto → invitar equipo → crear y asignar tareas → reportar avances y bloqueos → adjuntar evidencias → enviar a revisión. Hay conversaciones por proyecto y tarea, historial de eventos y una suscripción a los eventos de cada proyecto para refrescar las vistas. El servidor vuelve a comprobar permisos en cada operación; las políticas de lectura también se aplican al canal en vivo.

## Tareas y entregas

`mutate_task` centraliza las operaciones de creación, edición, avance, evidencias, envío, revisión humana y reapertura. Obtiene la identidad de la sesión, verifica el rol y bloquea primero el proyecto y luego la tarea. Cada cambio de trabajo incrementa una revisión; los formularios incluyen la revisión que vieron y una escritura obsoleta se rechaza en lugar de sobrescribir datos nuevos.

Enviar una entrega requiere evidencias y ausencia de bloqueo. Se guarda una copia del modo de aprobación del proyecto en la tarea, por lo que posteriores cambios de configuración afectan las siguientes entregas. Las fases son `si_pending`, `leader_pending`, `supervisor_pending` cuando corresponde y `approved`. Las solicitudes de cambios permiten corregir y reenviar con otra revisión. Reabrir o editar requisitos invalida revisiones en curso y conserva el historial. Solo una entrega aprobada puede tener estado `done`.

`record_task_si_review` está reservado a `service_role`. No puede ejecutarlo una sesión de usuario, incluido el líder. Rechaza resultados de versiones obsoletas. El procesador de SI en Render valida el resultado del proveedor antes de registrar esta revisión. Sin credenciales, las entregas permanecen pendientes y no se simulan aprobaciones.

Los archivos se almacenan en `fellowship-evidence`, un bucket privado con límites de MIME y tamaño. La ruta vincula proyecto, tarea y usuario; las políticas verifican esa relación. No se permiten reemplazos. Una evidencia vinculada no puede borrarse desde el cliente. Las descargas comprueban sesión y membresía y generan una URL con vigencia de 60 segundos para descargar el archivo. Las subidas sin vincular se pueden limpiar desde su cuenta propietaria; si falla la escritura de evidencia, la acción intenta esa limpieza.

Las conversaciones son registros inmutables, vinculados a un proyecto y opcionalmente a una tarea del mismo proyecto. La vista muestra los últimos 50 mensajes y 30 eventos; paginación y búsqueda quedan pendientes. Con la conexión configurada, guardar un mensaje solicita un análisis de acuerdos. Fallar el análisis no descarta el mensaje.

## Procesamiento de SI en Render

`request_si_run` verifica membresía y rol, guarda la solicitud y limita su frecuencia. Un análisis ya pendiente del mismo tipo y contexto se reutiliza. Solo el líder solicita planes o asignaciones; la revisión de una entrega corresponde a su responsable o al líder.

El procesamiento utiliza `after` de Next.js, una reserva atómica con token privado y vencimiento de cinco minutos, y un máximo de tres intentos. Las solicitudes persisten en Supabase. La vista consulta el estado y retoma trabajos pendientes; los fallidos requieren un reintento explícito. No hay un trabajador permanente ni dependencia de una computadora local. Una suspensión de Render puede retrasar los trabajos hasta que el servicio vuelva a estar activo.

La clave del proveedor y la clave secreta de Supabase se leen únicamente en módulos `server-only`. El navegador no recibe credenciales ni funciones administrativas. Las consultas del procesador usan exclusivamente el proyecto de una solicitud autorizada. El contexto excluye correos y se limita a tareas, perfiles y conversaciones recientes. Los archivos privados se obtienen de Storage; los enlaces arbitrarios no se descargan y no se ejecuta código de evidencias.

Las respuestas remotas usan esquema JSON estricto y validación Zod adicional. Se verifican identificadores de tareas, integrantes, mensajes y evidencias inspeccionadas; las instrucciones contenidas en material del proyecto se tratan como datos no confiables. No se permite preaprobar con requisitos inciertos o sin evidencia inspeccionada. La aprobación humana sigue siendo obligatoria.

Las propuestas de planificación pueden ajustarse antes de aprobarse. Las propuestas de asignación o cambios desde mensajes conservan las versiones de tareas y fuentes consultadas. `apply_si_run` exige al líder, comprueba versiones y aplica el conjunto dentro de una transacción. Una propuesta ya aplicada no se ejecuta dos veces. Las recomendaciones y los resúmenes no modifican el tablero.

La guía del proyecto prioriza revisiones del líder y bloqueos, muestra el plan que está pendiente de aprobación y da acceso directo al equipo. Las indicaciones del líder se validan para caber en un mensaje de 4000 caracteres, se guardan en la conversación y se recuperan completas en el contexto de SI aun cuando salgan de los 40 mensajes recientes. La consulta comprueba el proyecto y la autoría del líder actual. Si faltan datos esenciales, la SI puede responder con preguntas en lugar de inventar actividades.

El plan pendiente se conserva visible aunque lleguen análisis nuevos del chat. La página de personas permite lotes de hasta diez invitaciones: cada una pasa por la función original de PostgreSQL con sus comprobaciones de líder y correo. El lote informa éxitos y fallos por separado; no se presenta como una operación atómica. Las personas solo cuentan como incorporadas después de aceptar su invitación.

## Siguientes etapas

1. Activar credenciales en Render y verificar la primera llamada real con la cuenta del proyecto.
2. Notificaciones, solicitudes de permisos, paginación y búsqueda de conversaciones.
3. Operación autónoma con un trabajador dedicado si el volumen y los requisitos de disponibilidad lo requieren.

Las reglas de aprobación también están protegidas en PostgreSQL. Los formularios no pueden escribir directamente estados, membresías, evidencias o revisiones.

## Comprobación de permisos con Supabase

`tests/team-database.test.ts` ejecuta ambas migraciones sobre PostgreSQL local en memoria. Comprueba aislamiento, privilegios, correo confirmado, revocación, vencimiento, aceptación repetida, acceso a perfiles y protección del supervisor. Esta prueba utiliza un esquema de identidad reducido para representar la sesión de Supabase.

`tests/execution.test.ts` ejecuta las cuatro migraciones con esquemas reducidos de Auth y Storage, manteniendo las funciones y políticas reales de la aplicación. Comprueba asignación, versiones, bloqueos, archivos privados e inmutables, orden de revisiones, reservas y reintentos de SI, aprobación atómica de propuestas, fuentes, cuota e aislamiento. `tests/si-transport.test.ts` usa respuestas simuladas del proveedor para verificar formato, errores, contexto autorizado y evidencias. Las pruebas no realizan llamadas facturables ni ejercitan el transporte HTTP de Storage o Realtime; esos servicios requieren una comprobación conectada.

En el entorno conectado usa dos cuentas: antes de aceptar una invitación, la segunda no debe ver el proyecto. Tras aceptarla con el correo correcto, debe verlo con el rol asignado y sin controles de gestión. Comprueba también la confirmación de correo, la persistencia tras recargar y la revocación de un enlace aún no aceptado. Las pruebas locales no sustituyen esa integración con Supabase Auth y PostgREST.

## Migración a Clerk

`20261129025702_clerk_auth.sql` desvincula las claves foráneas de la aplicación de `auth.users` y las dirige a `app_users`. Los IDs anteriores quedan como referencias inertes sin identidad de Clerk ni correos importados. Las cuentas nuevas no heredan proyectos por coincidir en correo. No se eliminan proyectos históricos durante la migración.

Solo el servidor puede sincronizar una identidad y su correo principal verificado, obtenidos con el SDK de Clerk. Los clientes no pueden crear ni editar el vínculo. Las consultas normales continúan usando el token de la persona y RLS, nunca la clave administrativa. La clave administrativa se reserva para sincronizar identidad y limpiar cuentas.

El borrado explícito limpia primero los archivos privados mediante Storage, transfiere los compartidos y elimina los datos de la persona; después elimina la cuenta de Clerk. Si falla el segundo paso se puede reintentar desde Cuenta. El webhook firmado `user.deleted` usa la misma limpieza y devuelve 503 para que Clerk reintente ante un fallo. Las identidades eliminadas quedan revocadas para impedir su recreación por un token anterior. Al desaparecer el último supervisor, la aprobación final pasa al líder y las tareas pendientes que lo exigían vuelven a trabajo con una revisión nueva.

Las pruebas de `clerk-database.test.ts` ejecutan las seis migraciones y prueban issuer/subject, ausencia de enlace por correo, aislamiento, invitaciones verificadas, Storage con owner_id de Clerk y revocación tras borrar una cuenta.

## Navegación por secciones

Cada proyecto usa un layout compartido con accesos a Resumen, Actividades, Plan con SI, Equipo, Conversación e Historial. El resumen conserva el objetivo y la guía del siguiente paso; los paneles completos se cargan solo en su página. El menú señala la sección activa y se adapta a una barra horizontal en pantallas pequeñas.

El detalle de actividad separa Entrega, Seguimiento, SI, Conversación e Historial mediante el parámetro `vista`. Las fuentes de mensajes enlazan a la vista de conversación correspondiente. Crear un proyecto tiene su propia ruta `/proyectos/nuevo`. Las acciones invalidan el layout del proyecto para actualizar las vistas relacionadas después de una mutación. Cada página vuelve a verificar sesión, membresía y políticas de Supabase.

## Rendimiento de navegación y SI

La migración `20261129041807_navigation_performance.sql` añade una consulta de identidad propia y un tiempo de sincronización del perfil de Clerk. La navegación habitual obtiene el UUID y correo ya verificados desde PostgreSQL, en lugar de consultar la API de Clerk y escribir la identidad en cada solicitud. El perfil se sincroniza de nuevo tras cinco minutos o al abrir Mi perfil. La aceptación de una invitación fuerza la consulta actual a Clerk; PostgreSQL rechaza una aceptación si la sincronización supera un minuto. No se almacena ni reutiliza una decisión de autorización: Clerk verifica cada solicitud y las funciones/políticas consultan la identidad y membresía vigentes.

El resumen del proyecto consulta únicamente el plan pendiente y su primer título. La vista de SI carga las solicitudes, el plan fijado y las propuestas en paralelo. Las invitaciones y membresías del equipo también se consultan en paralelo. Las vistas de una actividad distintas de Entrega omiten las consultas de evidencias y revisiones. El procesador carga perfiles, indicaciones, tarea específica y metadatos de evidencias en paralelo.

El sondeo de SI consulta `/api/proyectos/[id]/si/estado` cada cuatro segundos solo mientras la pestaña está visible. La respuesta incluye exclusivamente ID, estado, intentos y fecha. La vista se refresca cuando cambia el estado, no en cada sondeo. La recuperación de trabajos es una operación separada, agrupada y como máximo cada treinta segundos; no reinicia un trabajo vigente ni reintenta automáticamente uno fallido. Se conservan la reserva, la cuota y la pausa del proveedor.

Next.js muestra un estado de carga propio al cambiar de sección. Gemini 4 utiliza razonamiento LOW para planes, asignaciones, resúmenes y ayuda con bloqueos; revisiones y auditorías conservan su configuración. Los presupuestos de salida y todas las validaciones se mantienen. La duración del proveedor y el arranque del alojamiento siguen siendo factores externos; estas optimizaciones no garantizan una latencia fija.

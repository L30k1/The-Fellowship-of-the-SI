# Activar el trabajo del proyecto

## Un único cambio en Supabase

Con las dos primeras migraciones aplicadas, abre SQL Editor, crea una consulta nueva y ejecuta una vez el contenido completo de `supabase/migrations/202611280003_execution.sql`. Añade tareas, evidencias, revisiones, conversaciones, historial de ejecución, políticas para archivos privados y la publicación de eventos por Realtime. Conserva los proyectos y perfiles existentes.

La migración requiere ejecutarse desde el SQL Editor de Supabase o una sesión administradora de migraciones, ya que configura el bucket y las políticas de Storage. No la ejecutes desde una sesión de integrante.

## Comprobar el recorrido

1. Mantén abierta la ventana de `iniciar.cmd` y recarga tu proyecto. El servidor de desarrollo detecta los cambios; si muestra un error de configuración, ciérralo con Ctrl+C y vuelve a ejecutar `iniciar.cmd`.
2. Como líder, abre **Crear una actividad**. Define responsable, fecha, horas, criterios de aceptación y evidencias requeridas. Puedes asignarte trabajo a ti mismo o a cualquier integrante incorporado.
3. Abre la tarjeta. El responsable o el líder puede reportar avance o marcar **Atorados**, indicando el motivo. Cambia a **En desarrollo** para retomar el trabajo.
4. Adjunta un enlace HTTPS a un documento o commit, o sube un JPG, PNG, WebP, PDF o TXT de hasta 10 MB. Si eliges archivo, se utiliza en lugar del enlace. El archivo se guarda de forma privada.
5. Pulsa **Enviar a revisión**. La entrega queda pendiente de la SI y, si la conexión está configurada, se crea una solicitud de análisis. Configura las credenciales y la cuarta migración según `docs/si-setup.md` para habilitar la revisión real. Después se habilitan las revisiones humanas que correspondan.
6. Prueba una conversación general en el proyecto y otra en la actividad. Usa dos cuentas en ventanas separadas para comprobar que comparten el proyecto y que los cambios se actualizan. **Actualizar** permite refrescar manualmente cuando la conexión en vivo no esté disponible.
7. Comprueba desde una cuenta ajena que no aparecen tareas, conversaciones ni evidencias. Desde una cuenta del equipo, descarga una evidencia para comprobar la integración de Storage.

## Revisiones y cambios

El servidor de la SI registra una revisión real para habilitar la revisión del líder. Después, el supervisor revisa si ese era el modo de aprobación al enviar la entrega. Un rechazo devuelve la actividad a ejecución con observaciones. El líder puede reabrir una actividad y cambiar su definición, lo que exige una revisión nueva antes de terminar.

La configuración de aprobación se fija en cada envío. Una entrega ya enviada conserva sus requisitos de aprobación aunque después cambie la configuración general del proyecto.

Las evidencias y revisiones se conservan como historial. Los archivos vinculados no se sustituyen ni se borran desde el cliente. Si hace falta corregir una evidencia, adjunta una versión nueva y explica el cambio en la conversación.

No se requiere Clerk para este recorrido. Las sesiones y los permisos continúan utilizando Supabase Auth.

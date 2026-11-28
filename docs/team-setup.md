# Activar y probar el equipo

## Actualizar Supabase

La primera migración ya debe estar aplicada. Abre SQL Editor en el proyecto de Supabase, crea una consulta nueva, copia el contenido completo de `supabase/migrations/202611280002_project_team.sql` y ejecuta **Run** una vez. Esta migración añade la gestión del equipo sin eliminar perfiles ni proyectos existentes. No vuelvas a ejecutar la primera.

Si aparece un error, conserva el mensaje y ejecuta `ROLLBACK` si el editor indica una transacción fallida antes de reintentar con la corrección correspondiente.

## Invitar a alguien

1. Inicia la aplicación con `iniciar.cmd` y entra con la cuenta que creó el proyecto.
2. Abre **Proyectos** y selecciona el proyecto.
3. Pulsa **Añadir personas** en la navegación del proyecto. Se abre una página dedicada con las personas incorporadas, las invitaciones y la aprobación final.
4. Añade de 1 a 10 correos sin repetir y selecciona **Integrante** o **Supervisor** para cada persona. Pulsa **Invitar persona** o **Invitar a N personas**, copia cada enlace y compártelo con su destinatario. La aplicación no envía un correo de invitación automáticamente. Si una invitación falla, se informa por separado y se conservan los enlaces creados correctamente.
5. Abre el enlace con la cuenta invitada. Para probar desde el mismo equipo puedes usar una ventana privada del navegador, manteniendo la sesión del líder en la ventana normal.
6. La cuenta invitada debe tener exactamente ese correo, confirmado en Supabase. Pulsa **Aceptar invitación**; el proyecto aparecerá en sus proyectos.

El enlace vence en siete días. Solo se muestra al crearlo; si lo pierdes, revoca la invitación pendiente y crea una nueva. Si fue aceptada, revocarla ya no retira a la persona del equipo.

El contador de personas incorporadas solo aumenta al aceptar. Las invitaciones pendientes aparecen por separado. Cada integrante completa sus habilidades desde **Mi perfil**; después, vuelve al proyecto y usa **Asignar actividades por capacidades** para pedir una propuesta a la SI.

## Supervisor y aprobación final

El líder puede cambiar el rol de integrantes existentes. Para seleccionar **Supervisor** en **Aprobación final**, debe haberse incorporado al menos una persona con ese rol. No se permite cambiar a integrante al último supervisor mientras tenga a cargo la aprobación final. Primero asigna otro supervisor o devuelve la aprobación al líder.

La configuración define quién dará el visto bueno definitivo en las nuevas entregas enviadas. No elimina las revisiones de la SI y del líder. Las entregas ya enviadas conservan su modo de aprobación.

## Alcance local

Una dirección `localhost` o `127.0.0.1` corresponde al equipo donde se abre. Por eso los enlaces actuales sirven para probar con distintas cuentas en este mismo equipo. La colaboración desde otros equipos requerirá una dirección publicada y accesible para ellos.

La transferencia de liderazgo y la salida de integrantes se implementarán en etapas posteriores. La asignación de tareas está disponible al aplicar la tercera migración.

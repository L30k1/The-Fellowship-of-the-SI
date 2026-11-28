# Activar la SI en Render

La SI se ejecuta en el servidor de Render y utiliza un proveedor remoto mediante API. Cada integrante accede con su cuenta de Fellowship; las credenciales se guardan una sola vez en el servidor. No requiere un proceso encendido en la computadora del líder ni una clave individual por integrante.

## 1. Obtener la clave del proveedor

Abre el [panel de claves](https://platform.openai.com/api-keys), crea o selecciona un proyecto para Fellowship y genera una clave con **Create new secret key**. Guarda el valor en tu gestor de contraseñas. Para el alta y cualquier configuración de cobro, cuenta con la autorización de tu madre, padre o tutor; una institución también puede gestionar la cuenta del proyecto.

La API puede generar cargos por consumo. Revisa el saldo, las condiciones y los límites en el [panel de facturación](https://platform.openai.com/settings/organization/billing/overview) antes de usarla. La facturación de la API es independiente de la suscripción de ChatGPT, aunque algunas cuentas pueden tener beneficios o créditos aplicables.

El modelo inicial es `gpt-5.4-mini`, que admite texto, imágenes, documentos y respuestas estructuradas. Se puede cambiar mediante `SI_MODEL` a otro modelo compatible con Responses y salidas estructuradas.

## 2. Obtener la clave de servidor de Supabase

En tu proyecto de Supabase abre **Settings → API Keys**. En **Secret keys**, crea o copia una clave de servidor para Fellowship. Su formato actual empieza con `sb_secret_`. Esta clave permite al servidor registrar revisiones de la SI y ejecutar los trabajos autorizados por el equipo.

La clave secreta se configura únicamente en Render. No la pegues en el chat, no la subas a GitHub y no utilices un nombre de variable que empiece con `NEXT_PUBLIC_`. La clave pública que ya usa la aplicación permanece igual.

## 3. Activar las tablas

En **SQL Editor**, ejecuta una vez `supabase/migrations/202611280004_si.sql`, después de las tres migraciones anteriores. Añade solicitudes persistentes, reservas de procesamiento, resultados y aprobación de propuestas. Conserva los perfiles, proyectos, tareas y entregas existentes.

## 4. Configurar Render

Sube los cambios de código a GitHub. En el servicio existente de Render entra en **Environment → Add Environment Variable** y agrega:

| Nombre | Valor |
| --- | --- |
| `SI_API_KEY` | La clave real del proveedor |
| `SUPABASE_SECRET_KEY` | La clave secreta real de tu proyecto Supabase |
| `SI_MODEL` | `gpt-5.4-mini` |

Conserva `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Guarda y despliega el último commit. En un Blueprint existente, las nuevas variables con `sync: false` no se agregan automáticamente: introdúcelas desde Environment.

No hace falta crear otro servidor, instalar Python o conectar la computadora local. No se incluye ninguna clave real en el repositorio ni en el navegador.

## 5. Probar en la dirección publicada

Entra a la URL HTTPS de Render e inicia sesión:

1. Abre un proyecto. El espacio **Super Inteligencia** indica si las variables necesarias están presentes; esto no certifica todavía que la clave o la cuota sean válidas.
2. Como líder abre **Actividades con SI**. En **Trabajar las actividades con la SI**, describe el resultado, requisitos, restricciones, fecha y dudas. Pulsa **Guardar indicaciones y proponer actividades**. Se guardan las indicaciones completas del líder para los análisis posteriores. Si falta información indispensable, la SI solicita aclaraciones; si puede avanzar, propone un plan ajustable. Espera el resultado, revisa y edita las tareas y pulsa **Aprobar plan y crear actividades**. Nada se crea hasta esa aprobación.
3. En **Añadir personas**, incorpora al equipo mediante invitaciones. Cada persona acepta y registra sus habilidades. **Asignar actividades por capacidades** propone responsables, plazos u horas para tareas existentes. Los cambios requieren aprobación del líder y no sobrescriben versiones que hayan cambiado desde el análisis.
4. Cualquier integrante puede pedir un **Resumen ejecutivo** o **Analizar acuerdos y cambios**. Las decisiones y propuestas enlazan los mensajes de origen. El contexto está limitado a las últimas tareas y conversaciones indicadas en pantalla.
5. Al reportar un bloqueo se solicita una recomendación. En la actividad también puedes usar **Pedir ayuda con el bloqueo**.
6. Al enviar una entrega se solicita su revisión. La SI inspecciona archivos privados JPG, PNG, WebP, PDF o TXT y compara los requisitos. Su preaprobación habilita la revisión del líder; la del supervisor se mantiene cuando corresponde.
7. Los mensajes generan análisis de acuerdos cuando la conexión está configurada. Si un análisis no pudo iniciarse o se alcanzó un límite, el mensaje permanece guardado y puedes solicitar el análisis desde el panel de la SI.

## Límites y comportamiento

- Se consideran hasta 30 actividades, 30 perfiles y 40 mensajes recientes. Algunos campos se recortan; la tarea específica y las últimas indicaciones del líder conservan su contenido completo. No se afirma haber revisado el historial entero.
- En una revisión se inspeccionan hasta 5 archivos, con un total de hasta 12 MB. Un TXT de más de 50.000 caracteres no se inspecciona. Adjunta un archivo más pequeño o un PDF si necesitas comprobar ese contenido.
- Los enlaces externos se incluyen como referencias, pero no se abren. Una URL por sí sola no permite verificar una entrega; adjunta archivos verificables. No se ejecutan comandos, código de repositorios ni instrucciones incluidas en los documentos.
- Cada proyecto puede crear hasta 50 solicitudes en 24 horas, incluidas las automáticas; cada cuenta puede crear hasta 5 por minuto. Un trabajo tiene un máximo de 3 intentos de procesamiento.
- Los resultados y errores quedan guardados. Ante fallos, usa **Reintentar solicitud**. Si se interrumpe el servidor, las reservas vencen a los 5 minutos y pueden recuperarse al volver al proyecto. No hay un proceso local que deba mantenerse encendido.
- Las tareas pendientes se intentan procesar después de la respuesta del servidor. La vista consulta su estado y permite retomar trabajos interrumpidos. No se promete procesamiento continuo si el servicio de Render está suspendido.
- Los cambios al plan siempre requieren aprobación del líder. Las revisiones obsoletas no alteran una tarea nueva. No se permite cerrar una entrega saltándose la revisión de la SI o la revisión humana.
- Las solicitudes utilizan `store: false` para desactivar la persistencia de respuestas en la API. Esto no implica una garantía de retención nula para todos los registros del proveedor; consulta sus condiciones de tratamiento de datos.

## Errores comunes

Un error 429 puede indicar saturación temporal, saldo agotado o límites de gasto y uso. La aplicación distingue los códigos de saldo, gasto y cuota, incluyendo `error.type=insufficient_quota`; no muestra los detalles originales ni las credenciales. Comprueba [Billing](https://platform.openai.com/settings/organization/billing/overview) y [Limits](https://platform.openai.com/settings/organization/limits) en la organización y el proyecto asociados a la clave de Render. Reintentar no resuelve un saldo agotado ni un límite de gasto.

Dentro de cada proceso del servidor se ejecuta un trabajo a la vez; las consultas repetidas de un mismo trabajo no crean más ejecuciones. Ante 429 o 503 temporal, se respeta `Retry-After` (o 60 segundos si no está disponible) antes de reclamar trabajos nuevos. Los trabajos que esperan siguen en la base de datos y se retoman mediante la consulta autenticada del proyecto. El trabajo que recibió el error necesita **Reintentar solicitud**. La pausa no consume intentos adicionales. Esta coordinación es por proceso: otros servicios que usen la cuenta también consumen los límites del proveedor. Si escalas a varias instancias, añade coordinación compartida para el límite global.

Los presupuestos máximos de respuesta son 8.000 tokens para planes, 2.500 para resúmenes y bloqueos y 4.500 para otros análisis. Reducen la reserva de tokens en solicitudes breves; no amplían los límites de la cuenta. Si el error aparece desde la primera petición, comprueba en Limits que el modelo configurado tenga capacidad suficiente para el contexto y la respuesta.

**Conexión pendiente:** falta alguna variable de servidor. **Cuota no disponible:** revisa Billing y los límites de la API. **Credencial no aceptada:** comprueba la clave y el acceso al modelo. **Aplicar cuarta migración:** falta actualizar Supabase. **La actividad cambió:** genera una propuesta o revisión nueva para la versión actual.

La compilación y las pruebas locales validan permisos, reservas, respuestas estructuradas y aprobaciones. La primera llamada real con tu cuenta, la descarga de archivos desde Storage y la ejecución en Render deben comprobarse después de configurar las credenciales.

Referencias oficiales: [inicio con la API](https://developers.openai.com/api/docs/quickstart), [salidas estructuradas](https://developers.openai.com/api/docs/guides/structured-outputs), [modelo inicial](https://developers.openai.com/api/docs/models/gpt-5.4-mini), [claves de Supabase](https://supabase.com/docs/guides/getting-started/api-keys), [facturación de la API](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform), [condiciones de uso](https://openai.com/policies/terms-of-use/).

Diagnóstico: [errores del proveedor](https://developers.openai.com/api/docs/guides/error-codes), [límites y tiempos de espera](https://developers.openai.com/api/docs/guides/rate-limits).

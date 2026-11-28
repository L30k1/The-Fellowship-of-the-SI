# Activar la SI en Render

La SI se ejecuta en el servidor de Render y utiliza un proveedor remoto mediante API. Cada integrante accede con su cuenta de Fellowship; las credenciales se guardan una sola vez en el servidor. No requiere un proceso encendido en la computadora del líder ni una clave individual por integrante.

## 1. Obtener la clave del proveedor

La integración utiliza la API de Gemini de Google. La cuenta y la clave deben ser gestionadas por una persona adulta o por la institución, conforme a los [requisitos de uso de Gemini](https://ai.google.dev/gemini-api/terms). El administrador puede obtener la clave en el [panel de claves de Google](https://aistudio.google.com/api-keys) y guardarla directamente en las variables del servidor.

La API tiene cuotas y puede generar cargos según el modelo y la modalidad de uso. El administrador debe revisar las [tarifas](https://ai.google.dev/gemini-api/docs/pricing) y los [límites](https://ai.google.dev/gemini-api/docs/rate-limits) del proyecto.

El modelo inicial es `gemini-4-hydrogen`. Se puede cambiar mediante `SI_MODEL` a otro modelo de Gemini compatible con `generateContent`, texto, imágenes, PDF y modo JSON. Usa el identificador del modelo sin el prefijo `models/`.

La solicitud utiliza `responseMimeType: application/json`. El contrato de cada operación se incluye en las instrucciones, sin enviar `responseJsonSchema` ni `responseSchema` a Gemini. Así se evita el rechazo del esquema por restricciones de compatibilidad o complejidad. Antes de guardar un resultado, el servidor valida estrictamente sus campos, límites, responsables, fuentes, evidencias y permisos. Una respuesta inválida no aplica cambios.

## 2. Obtener la clave de servidor de Supabase

En tu proyecto de Supabase abre **Settings → API Keys**. En **Secret keys**, crea o copia una clave de servidor para Fellowship. Su formato actual empieza con `sb_secret_`. Esta clave permite al servidor registrar revisiones de la SI y ejecutar los trabajos autorizados por el equipo.

La clave secreta se configura únicamente en Render. No la pegues en el chat, no la subas a GitHub y no utilices un nombre de variable que empiece con `NEXT_PUBLIC_`. La clave pública que ya usa la aplicación permanece igual.

## 3. Activar las tablas

En **SQL Editor**, ejecuta una vez `supabase/migrations/202611280004_si.sql`, después de las tres migraciones anteriores. Añade solicitudes persistentes, reservas de procesamiento, resultados y aprobación de propuestas. Conserva los perfiles, proyectos, tareas y entregas existentes.

## 4. Configurar Render

Sube los cambios de código a GitHub. En el servicio existente de Render entra en **Environment → Add Environment Variable** y agrega:

| Nombre | Valor |
| --- | --- |
| `SI_API_KEY` | La clave de Gemini gestionada por el administrador |
| `SUPABASE_SECRET_KEY` | La clave secreta real de tu proyecto Supabase |
| `SI_MODEL` | `gemini-4-hydrogen` |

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
- Las solicitudes usan `generateContent` sin crear conversaciones persistentes. El tratamiento de los datos depende de las condiciones de Gemini y de la modalidad de uso; consulta las condiciones del proveedor antes de enviar información del equipo.

## Errores comunes

Un error 429 (`RESOURCE_EXHAUSTED`) puede indicar que se alcanzaron los límites de solicitudes, tokens o cuota del proyecto de Google. Revisa los límites del modelo y la facturación en la cuenta administradora. Un error 400 con `API_KEY_INVALID` o `API_KEY_EXPIRED`, o un 401/403, se muestra como credencial no aceptada. Un 404 indica que el modelo no está disponible.

Dentro de cada proceso del servidor se ejecuta un trabajo a la vez; las consultas repetidas de un mismo trabajo no crean más ejecuciones. Ante 429 o 503 temporal, se respeta `Retry-After` o `RetryInfo.retryDelay` de Gemini (o 60 segundos si ninguno está disponible) antes de reclamar trabajos nuevos. Los trabajos que esperan siguen en la base de datos y se retoman mediante la consulta autenticada del proyecto. El trabajo que recibió el error necesita **Reintentar solicitud**. La pausa no consume intentos adicionales. Esta coordinación es por proceso: otros servicios que usen la cuenta también consumen los límites del proveedor. Si escalas a varias instancias, añade coordinación compartida para el límite global.

Para los planes con Gemini 4 Hydrogen, Carbon, Argon o Neon se configura `thinkingConfig.thinkingLevel: LOW` y se piden descripciones concisas. El presupuesto de salida se conserva para evitar respuestas truncadas; las revisiones de entregas conservan su configuración de razonamiento. La pantalla consulta las solicitudes activas cada 3 segundos y evita solapar consultas. Los registros `[SI] analysis_completed` separan `contextMs` y `generationMs`, sin incluir claves ni contenido del proyecto. Estos tiempos permiten distinguir la carga de Supabase de la generación del proveedor; no incluyen la espera en cola ni el arranque del servidor.

Los presupuestos máximos de respuesta son 8.000 tokens para planes, 2.500 para resúmenes y bloqueos y 4.500 para otros análisis. Reducen la reserva de tokens en solicitudes breves; no amplían los límites de la cuenta. Si el error aparece desde la primera petición, comprueba en Limits que el modelo configurado tenga capacidad suficiente para el contexto y la respuesta.

**Conexión pendiente:** falta alguna variable de servidor. **Cuota no disponible:** revisa Billing y los límites de la API. **Credencial no aceptada:** comprueba la clave y el acceso al modelo. **Aplicar cuarta migración:** falta actualizar Supabase. **La actividad cambió:** genera una propuesta o revisión nueva para la versión actual.

La compilación y las pruebas locales validan permisos, reservas, respuestas estructuradas y aprobaciones. La primera llamada real con tu cuenta, la descarga de archivos desde Storage y la ejecución en Render deben comprobarse después de configurar las credenciales.

Referencias oficiales: [API generateContent](https://ai.google.dev/api/generate-content), [salidas estructuradas](https://ai.google.dev/gemini-api/docs/structured-output), [modelos](https://ai.google.dev/gemini-api/docs/models), [claves de Supabase](https://supabase.com/docs/guides/getting-started/api-keys), [diagnóstico de Gemini](https://ai.google.dev/gemini-api/docs/troubleshooting).

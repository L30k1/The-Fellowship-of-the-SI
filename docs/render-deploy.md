# Desplegar en Render

La aplicación necesita un **Web Service** de Node.js. Sus acciones de servidor, sesiones y descargas privadas requieren un servidor Next.js.

## Preparar GitHub

Sube a la rama `main` de `L30k1/The-Fellowship-of-the-SI` todos los cambios de esta aplicación, incluidas las nuevas carpetas, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.node-version` y `render.yaml`. Hay cambios locales que deben estar en GitHub antes de crear el servicio. `.env.local` permanece excluido por `.gitignore`; sus valores se configuran desde Render.

Las seis migraciones deben estar aplicadas en el proyecto existente de Supabase. Render no ejecuta migraciones automáticamente ni necesita crear otra base de datos.

## Crear el servicio manualmente

En https://dashboard.render.com selecciona **New → Web Service**, conecta GitHub y elige el repositorio.

| Campo | Valor |
| --- | --- |
| Name | `fellowship-si` u otro nombre disponible |
| Language / Runtime | `Node` |
| Branch | `main` |
| Root Directory | Vacío: el proyecto está en la raíz |
| Build Command | `corepack pnpm install --frozen-lockfile --prod=false && corepack pnpm build` |
| Start Command | `node node_modules/next/dist/bin/next start --hostname 0.0.0.0` |
| Instance Type | `Free`, si está disponible para tu cuenta, para la prueba inicial |

El archivo `.node-version` fija Node.js 24.22.1. El campo `packageManager` fija pnpm 11.25.0. Next.js usa el puerto de la variable `PORT` que proporciona Render; el comando de inicio acepta conexiones en `0.0.0.0`.

Se invoca pnpm directamente con Corepack, sin ejecutar `corepack enable`: Render mantiene `/usr/bin` en modo de solo lectura y esa activación intenta modificarlo. El comando de inicio usa Node.js directamente. Si configuras el servicio manualmente, puedes añadir `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` para evitar solicitudes interactivas durante la descarga del gestor.

Antes del primer despliegue, añade en **Environment** los valores reales de tu `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=URL_DE_TU_PROYECTO
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=TU_CLAVE_PUBLICA
```

Después pulsa **Deploy Web Service** y espera a que el estado sea **Live**. Abre la dirección HTTPS que entregue Render. Si modificas estas variables después, ejecuta un nuevo despliegue con compilación: Next.js incorpora las variables públicas durante la compilación.

Si el servicio ya falló con `EROFS` al ejecutar `corepack enable`, actualiza **Settings → Build & Deploy → Build Command** y **Start Command** con los valores anteriores, guarda los cambios y usa **Manual Deploy → Deploy latest commit**. Sube también el `render.yaml` corregido para conservar la configuración en GitHub.

## Alternativa con Blueprint

El repositorio incluye `render.yaml`. Puedes usar **New → Blueprint**, seleccionar el repositorio y proporcionar las dos variables solicitadas. El archivo configura un servicio inicial en el plan `free`; revisa la configuración y las condiciones que muestre Render antes de crearlo. Usa esta alternativa o la creación manual para evitar crear dos servicios.

## Actualizar Supabase Auth

Sigue la [guía de Clerk](clerk-setup.md) para configurar las claves, la integración de Supabase y el webhook. Si usas un dominio propio, configura `APP_URL` con su origen HTTPS. Render proporciona su dirección automáticamente mediante `RENDER_EXTERNAL_URL`.

En **Authentication → URL Configuration** establece **Site URL** como la URL HTTPS real que te dio Render. Si también seguirás usando el proyecto en local, conserva `http://localhost:3000` y `http://127.0.0.1:3000` en las URL de redirección permitidas. Guarda los cambios.

Comprueba registro y confirmación de correo desde la dirección publicada, inicio de sesión, edición del perfil, creación de tareas y descarga de un archivo privado. Las sesiones de localhost y de la dirección publicada son independientes: inicia sesión de nuevo en Render. Los enlaces de invitación creados allí usarán la dirección publicada; genera enlaces nuevos para compartir con el equipo.

## Estado del producto

El despliegue publica las funciones actuales. Para activar la SI agrega manualmente `SI_API_KEY`, `SUPABASE_SECRET_KEY` y `SI_MODEL` según [la guía de SI](si-setup.md). Los integrantes usan la conexión del servidor desde la URL publicada; la computadora local puede estar apagada. La autenticación usa Clerk y sus tokens acceden a Supabase mediante la integración nativa.

Referencias oficiales: [Next.js en Render](https://render.com/docs/deploy-nextjs-app), [servicios web y puerto](https://render.com/docs/web-services), [versiones de Node.js](https://render.com/docs/node-version), [variables de entorno](https://render.com/docs/configure-environment-variables), [URLs de Supabase Auth](https://supabase.com/docs/guides/auth/redirect-urls).

La versión con Clerk requiere también las variables declaradas en `render.yaml`, las seis migraciones y la configuración de autenticación externa antes de habilitar el servicio. Usa claves de producción para un despliegue público de producción.

# Clerk y Supabase

## Identidad y cuentas nuevas

Aplicación Clerk seleccionada: `app_3Mkzm8eyzfhbfK3qPmYWqdnW0wz`. Las cuentas de Supabase Auth no se importan. Los UUID históricos solo se conservan como referencias inertes para no borrar proyectos durante el cambio; una cuenta de Clerk nunca hereda sus datos por correo. Los roles siguen siendo por proyecto en PostgreSQL.

## Desarrollo

1. Instala dependencias con `pnpm install --frozen-lockfile`.
2. Si faltan claves de Clerk, ejecuta `pnpm dlx clerk@latest auth login` y vincula la aplicación seleccionada. En una instalación ya integrada usa `link --app app_3Mkzm8eyzfhbfK3qPmYWqdnW0wz` y `env pull`; no vuelvas a ejecutar init.
3. Añade a `.env.local` la URL pública, la clave pública y `SUPABASE_SECRET_KEY` del proyecto Supabase. La clave secreta es exclusivamente del servidor y ahora también se necesita para vincular cuentas, aunque no actives la SI. No reemplaces todo el archivo ni publiques sus valores.
4. Aplica las migraciones en orden. Para un proyecto ya configurado con las primeras cinco, aplica únicamente `20261129025702_clerk_auth.sql` al cambiar a esta versión. Despliega el código y la migración como una misma operación: las sesiones antiguas dejarán de tener acceso.
5. Clerk debe emitir el claim `role: authenticated`. El ajuste revisable está en `config/clerk-supabase.json`: `pnpm dlx clerk@latest config patch --file config/clerk-supabase.json --dry-run` y después el mismo comando con `--yes` en lugar de `--dry-run`.
6. En Supabase → Authentication → Third-Party Auth activa Clerk con la URL completa `https://apparent-panda-6289.clerk.accounts.dev` para desarrollo. El formulario hospedado exige el prefijo HTTPS. `supabase/config.jsonc` declara esta integración para el stack local. La CLI probada no la registró en el proyecto hospedado al ejecutar config push: verifica y activa la integración directamente en el Dashboard.
7. Ejecuta `pnpm dev`, abre `/sign-up` y crea una cuenta nueva. Las páginas `/sign-in` y `/sign-up` están en español; el acceso incluye la recuperación de cuenta y los proveedores habilitados en Clerk.

## Borrado de cuentas y webhook

El borrado explícito se hace desde Mi perfil o Cuenta. Cuenta permite reintentar incluso si la limpieza de datos terminó pero falló la eliminación en Clerk. Además, configura un endpoint en Clerk Webhooks para `user.deleted`, dirigido a `https://TU_DOMINIO/api/webhooks/clerk`. Guarda su secreto de firma en `CLERK_WEBHOOK_SIGNING_SECRET` y configura `CLERK_ISSUER_URL` con el issuer de esa misma instancia. Así también se limpian los datos cuando se borra una cuenta desde el Dashboard de Clerk. Sin este webhook, las eliminaciones externas no disparan la limpieza automática.

El endpoint verifica la firma antes de tocar datos, es idempotente y devuelve error para que se reintente si falla Storage o PostgreSQL. La ruta de login no acepta URLs externas como destino de una invitación. Los enlaces antiguos de confirmación de Supabase ya no abren una sesión.

## Producción en Render

Configura las variables de `render.yaml` con las claves de la instancia de producción de Clerk y el proyecto de Supabase correspondiente. Añade la integración de ese issuer en Supabase. El dominio de desarrollo declarado en `supabase/config.jsonc` no debe sustituir el de producción. Esta tarea no crea automáticamente una instancia de producción, un dominio propio ni un webhook público: dependen del despliegue elegido.

## Verificación

- `pnpm typecheck`
- `pnpm test`: incluye migraciones reales en PostgreSQL local, identidades Clerk, invitaciones, RLS y Storage.
- `pnpm build`
- Dos cuentas conectadas: crear proyecto, invitar, aceptar con correo principal verificado, subir evidencia, descargarla y comprobar actualizaciones en vivo. Una tercera cuenta no debe poder ver el proyecto.

Los tests locales no prueban la verificación real de firmas JWT por el gateway de Supabase ni la entrega de webhooks. Verifica ambos servicios conectados antes de abrir el acceso público.

Referencias: [Clerk en Next.js](https://clerk.com/docs/nextjs/getting-started/quickstart), [integración nativa con Supabase](https://supabase.com/docs/guides/auth/third-party/clerk).

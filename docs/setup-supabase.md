# Conectar Supabase por primera vez

1. Entra en https://supabase.com/dashboard y crea tu cuenta o inicia sesión.
2. Crea un proyecto nuevo para desarrollo, por ejemplo `fellowship-dev`. Elige una región cercana a tus usuarios y guarda la contraseña de la base de datos en tu gestor de contraseñas. La aplicación no necesita esa contraseña.
3. Cuando el proyecto esté disponible, abre **SQL Editor** y aplica las cuatro migraciones de `supabase/migrations` en consultas separadas y en orden numérico: `202611280001_foundation.sql`, `202611280002_project_team.sql`, `202611280003_execution.sql` y `202611280004_si.sql`. Ejecuta cada una una sola vez. Si ya aplicaste las tres primeras, ejecuta únicamente la cuarta. Crean la estructura, los permisos, el equipo, el flujo de trabajo y las solicitudes de SI.
4. En **Authentication → URL Configuration**, configura **Site URL** como `http://localhost:3000` para el desarrollo local.
5. Abre **Connect** y localiza **Project URL** y **Publishable key**. No uses una clave secreta ni una clave `service_role`.
6. En la terminal de este repositorio ejecuta `Copy-Item .env.example .env.local` y edita `.env.local` con los valores reales:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://TU-PROYECTO.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=TU-CLAVE-PUBLICA
```

7. Ejecuta `pnpm install` si aún no se completó la instalación, después `pnpm dev`, y abre http://localhost:3000.
8. Crea una cuenta desde **Cuenta**. Configura la plantilla y las redirecciones de [confirmación de correo](email-confirmation.md). Abre el correo más reciente y pulsa el botón para confirmar tu cuenta. Puedes reenviar la confirmación desde Cuenta.
9. Guarda tu perfil y crea un proyecto. Recarga la página para comprobar la persistencia. Con una segunda cuenta, comprueba que el proyecto de la primera no aparece.

El archivo `.env.local` está excluido de Git. Las dos variables anteriores son públicas por diseño; la protección de los registros depende de las políticas aplicadas en el paso 3. No publiques contraseñas ni claves secretas.

Para una prueba automatizada de permisos, ejecuta `supabase/tests/access-control.sql` solo en la instancia de desarrollo. Si aparece un error, ejecuta `ROLLBACK` antes de continuar. El script no sustituye la comprobación completa del flujo de acceso y persistencia.

Referencias oficiales: [Next.js con Supabase](https://supabase.com/docs/guides/getting-started/quickstarts/nextjs), [URLs de autenticación](https://supabase.com/docs/guides/auth/redirect-urls).

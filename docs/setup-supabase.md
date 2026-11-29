# Conectar Supabase con Clerk

Clerk gestiona el acceso; Supabase almacena los datos y aplica permisos. Sigue [la guía de Clerk](clerk-setup.md) para conectar ambos servicios. Para una base nueva, aplica las seis migraciones de `supabase/migrations` en orden. No vuelvas a ejecutar migraciones ya aplicadas.

Las claves públicas de Supabase pueden ir en el navegador. `SUPABASE_SECRET_KEY` se usa exclusivamente en el servidor para sincronizar identidades y limpiar cuentas.

Verifica el aislamiento con dos cuentas distintas, acepta una invitación con el correo principal verificado y comprueba que un integrante no pueda gestionar el equipo. Las pruebas PostgreSQL locales se ejecutan con `pnpm test`; no sustituyen la comprobación conectada de Auth externo, Storage y Realtime.

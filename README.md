# Fellowship · SI

Plataforma de proyectos para equipos empresariales y académicos. Primera etapa: autenticación, perfil y creación de proyectos con permisos por membresía.

## Iniciar en local

En este equipo puedes hacer doble clic en `iniciar.cmd`, o ejecutar `.\iniciar.cmd` desde PowerShell. El lanzador inicia Next.js directamente con Node.js del entorno local de Codex cuando está disponible, o con Node.js instalado en Windows. Requiere las dependencias ya instaladas y no modifica el PATH de Windows. Deja abierta la ventana mientras usas la aplicación. En otros equipos instala los requisitos siguientes.

Requisitos: Node.js 22.12 o posterior, pnpm y un proyecto de Supabase.

Si todavía no tienes uno, sigue [la guía de configuración](docs/setup-supabase.md).

```powershell
pnpm install
Copy-Item .env.example .env.local
```

Configura `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` en `.env.local` desde la configuración de Supabase. Nunca coloques una clave secreta o de servicio en variables `NEXT_PUBLIC_*`. No subas `.env.local` al repositorio.

Aplica `supabase/migrations/202611280001_foundation.sql` en el editor SQL de un proyecto nuevo de Supabase. Con la CLI también puedes usar `supabase db push` después de vincular el proyecto. La migración se aplica una sola vez; los cambios posteriores deben utilizar migraciones nuevas.

En Supabase Auth configura Site URL como `http://localhost:3000`. Si habilitas confirmación por correo, conserva la plantilla estándar: el usuario confirma desde el correo y después inicia sesión con contraseña.

```powershell
pnpm dev
```

Abre http://localhost:3000. Sin variables se muestra la portada y un aviso de configuración; no se habilita el acceso ni se guardan datos ficticios.

## Comprobaciones

```powershell
pnpm test
pnpm typecheck
pnpm build
```

Comprueba persistencia creando una cuenta, guardando el perfil, creando un proyecto y recargando la página. Verifica el aislamiento con una segunda cuenta según `docs/architecture.md`. En una instancia de desarrollo puedes ejecutar `supabase/tests/access-control.sql` para comprobar políticas y privilegios; el script revierte sus datos al terminar.

## Alcance

Implementado en código: registro, acceso, cierre y renovación de sesión, perfil editable, listado y creación transaccional de proyectos, membresía de líder y evento de creación. La base contempla los roles supervisor e integrante.

Pendiente: invitaciones, asignación de roles, edición de proyectos, tareas, evidencias, chats, bitácora visible, notificaciones y conexión de la SI. El tablero es la estructura vacía de una siguiente etapa. No hay despliegue configurado.

Consulta `docs/architecture.md` para estructura y comprobaciones de permisos.

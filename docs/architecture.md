# Arquitectura · Primera etapa

Aplicación modular Next.js con App Router y TypeScript. PostgreSQL en Supabase almacena los datos. Supabase Auth gestiona las sesiones mediante cookies. Las acciones de servidor validan entradas y comprueban la sesión; PostgreSQL aplica políticas por registro como segunda barrera.

## Estructura

- `src/app`: rutas, formularios y acciones de servidor.
- `src/lib`: configuración, sesión y cliente de Supabase exclusivo del servidor.
- `src/modules/projects`: reglas y validaciones de dominio.
- `supabase/migrations`: esquema versionado, privilegios, políticas y operaciones transaccionales.
- `tests`: reglas de aprobación y validación.

## Responsabilidades y alcance

Líder: dirige y aprueba el trabajo. Supervisor: supervisa y puede asumir la aceptación final. Integrante: ejecuta actividades. Los roles pertenecen al proyecto.

La primera etapa crea al autor como líder mediante una operación atómica. No expone escrituras directas sobre membresías, eventos ni modo de aprobación. Las invitaciones y designación de supervisor se implementarán con comprobaciones del líder en la siguiente etapa.

El campo organización del perfil es descriptivo. Las organizaciones con membresías y administración propias todavía no están implementadas. Actualmente el aislamiento se aplica por proyecto.

Flujo implementado: registro o acceso → editar perfil → crear proyecto empresarial o académico → consultar proyecto y tablero vacío. La creación registra un evento consultable en la base; la interfaz de bitácora está pendiente.

## Siguientes etapas

1. Invitaciones, equipo y configuración de aprobaciones.
2. Tareas, evidencias, historial y estados controlados en PostgreSQL.
3. Conversaciones y propuestas de actualización vinculadas a mensajes de origen.
4. SI mediante procesos de segundo plano con reintentos y registro de resultados.

Las funciones de aprobación de TypeScript documentan y prueban reglas acordadas; todavía no controlan tareas reales. Al incorporar tareas, esas condiciones también deben protegerse en PostgreSQL. La SI no está conectada ni se simulan sus revisiones.

## Comprobación de permisos con Supabase

Usa dos cuentas: una crea un proyecto y la otra no puede leerlo, leer sus integrantes ni sus eventos, ni modificar membresías. Comprueba también que una cuenta no modifica el perfil de otra y que una sesión anónima no ejecuta `create_project`. Estas comprobaciones requieren una instancia conectada y no se sustituyen por las pruebas unitarias.

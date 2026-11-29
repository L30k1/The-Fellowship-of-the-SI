# Fellowship · SI

Fellowship es una plataforma web de gestión de proyectos para equipos empresariales y académicos. Reúne objetivos, personas, actividades, conversaciones y evidencias en un mismo espacio, con apoyo de la Super Inteligencia (SI) para planificar el trabajo y revisar las entregas.

Su propósito es resolver la falta de claridad sobre qué debe hacerse, quién es responsable y cómo se comprueba que un resultado cumple lo acordado. Para ello, transforma los objetivos de un proyecto en actividades con responsables, fechas, criterios de aceptación y evidencias requeridas.

## Estado actual del registro

**La creación de nuevas cuentas está temporalmente bloqueada por un problema con el servicio de Supabase, utilizado para la base de datos y la autenticación de la plataforma.**

El problema identificado corresponde al límite de envío de correos de confirmación. Al alcanzarse ese límite, las personas no pueden completar normalmente el registro de una cuenta nueva. La incidencia afecta al proceso de registro y confirmación; las cuentas que ya están creadas y confirmadas pueden utilizar la opción **Iniciar sesión**.

## Cuenta para acceder

Para entrar a la plataforma, abre **Cuenta**, introduce los siguientes datos y pulsa **Iniciar sesión**:

| Dato | Valor |
| --- | --- |
| Correo electrónico | `leokike.kong@gmail.com` |
| Contraseña | `12345678` |

Esta cuenta ya está creada y su correo está confirmado, por lo que no necesita un registro nuevo ni otro correo de confirmación.

## Descripción de la página

### Inicio

La página principal presenta Fellowship, su propósito y su enfoque de trabajo: definir un resultado compartido, conectar las capacidades del equipo, construir con seguimiento y validar cada entrega. Incluye accesos a los proyectos, al perfil y a la cuenta.

La plataforma está orientada a empresas, instituciones educativas y equipos multidisciplinarios que necesitan coordinar responsabilidades y mantener visibles sus avances.

### Cuenta y acceso

La sección **Cuenta** reúne el inicio de sesión mediante correo y contraseña, la creación de cuentas y el reenvío de confirmaciones. Cuando una persona ya está autenticada, permite cerrar la sesión.

El registro contempla la verificación del correo electrónico. Esta comprobación también permite que las invitaciones de un proyecto se acepten con la cuenta a la que fueron dirigidas. La disponibilidad de nuevos registros está sujeta a la incidencia descrita anteriormente.

### Perfil personal

En **Mi perfil**, cada persona puede registrar su nombre, empresa o institución, formación académica, habilidades técnicas y personales y roles habituales.

Esta información ayuda a conocer las capacidades del equipo y sirve como contexto para proponer una distribución del trabajo acorde con las habilidades y la carga visible de sus integrantes.

### Proyectos

La sección **Proyectos** permite consultar los espacios a los que pertenece una persona y crear un proyecto con nombre, objetivo y contexto empresarial o académico.

Cada proyecto reúne su equipo, tablero de actividades, conversaciones, historial y herramientas de SI. La guía del líder muestra acciones según la situación del proyecto, como preparar el plan, revisar una propuesta, incorporar integrantes o atender un bloqueo.

### Equipo y roles

El espacio de personas permite al líder generar invitaciones dirigidas a un correo electrónico y compartir sus enlaces. También puede consultar invitaciones pendientes, revocarlas y administrar los roles del equipo.

Los roles tienen responsabilidades distintas:

- **Líder:** define actividades, incorpora personas, distribuye responsabilidades, aprueba propuestas de la SI y revisa las entregas.
- **Supervisor:** realiza la aprobación final cuando el proyecto requiere esa intervención.
- **Integrante:** participa en el proyecto, comunica avances y bloqueos y presenta evidencias de sus actividades.

Cada persona accede a la información de los proyectos a los que pertenece. Los permisos determinan qué operaciones puede realizar dentro de ellos.

### Tablero de actividades

El tablero organiza el trabajo en actividades pendientes, en progreso, bloqueadas y terminadas. Cada actividad incluye título, descripción, responsable, fecha de entrega, estimación de horas, criterios de aceptación y evidencias requeridas.

Las tarjetas muestran el avance y permiten abrir el detalle de una actividad. El líder puede crear y ajustar definiciones; el responsable o el líder puede comunicar avances, explicar bloqueos y preparar una entrega.

### Detalle de una actividad y evidencias

La página de una actividad reúne sus requisitos, progreso, responsable, fecha, horas estimadas, evidencias, revisiones, conversación e historial.

Las evidencias pueden ser enlaces o archivos JPG, PNG, WebP, PDF y TXT, con un máximo de 10 MB por archivo. Los archivos se almacenan de forma privada y su consulta depende del acceso al proyecto.

Al enviar una entrega, comienza un proceso de revisión: primero interviene la SI, después el líder y, cuando corresponde, el supervisor. Las observaciones permiten solicitar cambios y presentar una nueva versión. El proyecto conserva el historial de las revisiones.

### Super Inteligencia

La SI utiliza Gemini para analizar el contexto disponible del proyecto y apoyar al equipo en distintas tareas:

- Proponer un plan de actividades a partir del objetivo y las indicaciones del líder.
- Sugerir responsables, fechas u horas según las capacidades y la carga del equipo.
- Elaborar resúmenes de avances, decisiones y bloqueos.
- Identificar acuerdos en las conversaciones y proponer ajustes con referencia a sus mensajes de origen.
- Recomendar acciones para atender un bloqueo.
- Comparar las evidencias adjuntas con los requisitos de una entrega.

Las actividades propuestas pueden revisarse y editarse antes de aprobarlas. Los cambios al plan requieren la aprobación del líder y las entregas mantienen la revisión humana correspondiente.

Los resultados se conservan en el proyecto para consultarlos después. La disponibilidad y el tiempo de respuesta de estas funciones dependen de la conexión con el proveedor de SI.

### Conversaciones e historial

Fellowship incluye una conversación general por proyecto y conversaciones específicas por actividad. Estos espacios permiten compartir avances, preguntas y acuerdos junto al trabajo al que se refieren.

El historial muestra actualizaciones como creación y modificación de actividades, reportes de bloqueos, envío de evidencias, revisiones y aplicación de propuestas. El seguimiento de cambios ayuda a mantener las vistas actualizadas mientras participa el equipo.

### Borrado de cuenta

Desde **Mi perfil** existe una opción para borrar la cuenta mediante una confirmación explícita. El proceso elimina la cuenta y el perfil, junto con los proyectos donde esa persona sea el único integrante.

En los proyectos compartidos se conservan las aportaciones y el historial sin el perfil de la persona eliminada. Sus actividades quedan sin responsable y, si era líder, el liderazgo pasa a otro integrante. Las aprobaciones de supervisor se mantienen cuando el proyecto las requiere.

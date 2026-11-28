# Confirmación de correo e invitaciones

Primero despliega el código actualizado en Render. No hace falta una migración nueva.

1. En Supabase, abre **Authentication → URL Configuration**. Pon en **Site URL** la dirección HTTPS real de Render, sin una ruta adicional.
2. En **Redirect URLs** añade esa dirección seguida de `/**`. Si usas desarrollo local, añade también `http://localhost:3000/**` y `http://127.0.0.1:3000/**`.
3. En **Authentication → Email Templates → Confirm signup**, copia el contenido de [confirm-signup.html](../supabase/templates/confirm-signup.html) y guarda. La plantilla permite confirmar desde otro dispositivo. La aplicación muestra un botón antes de consumir el enlace para evitar que una vista previa del correo lo agote.
4. Abre la invitación original en la aplicación publicada. En Cuenta escribe el correo invitado y pulsa **Reenviar confirmación**. Usa el correo más reciente, confirma y después acepta la invitación.

Si la cuenta ya está confirmada, inicia sesión con su contraseña. Si el enlace venció, reenvía la confirmación. Los límites de correo pueden requerir esperar o configurar SMTP; no envíes correos repetidamente. Mantén activada la confirmación: aceptar una invitación requiere un correo confirmado.

Render proporciona automáticamente `RENDER_EXTERNAL_URL`. Si usas dominio propio, configura `APP_URL` con ese origen HTTPS y actualiza también las direcciones de Supabase. `APP_URL` nunca contiene claves.

La aplicación admite también la plantilla estándar mediante `/auth/callback`. Si ese enlace se abre en un navegador sin el verificador de sesión, ofrece iniciar sesión o reenviar la confirmación y conserva la invitación. No muestra códigos ni enlaces secretos en los mensajes de error.

Validación local: pruebas con respuestas simuladas; no se enviaron correos reales. Después del despliegue comprueba el flujo con una invitación de prueba.

Referencias: [redirecciones de Supabase](https://supabase.com/docs/guides/auth/redirect-urls), [plantillas de correo](https://supabase.com/docs/guides/auth/auth-email-templates).

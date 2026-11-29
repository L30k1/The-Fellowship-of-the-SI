# Verificación de correo

La verificación y la recuperación de acceso corresponden a Clerk. Las plantillas y redirecciones de Supabase Auth ya no se usan. Los enlaces antiguos `/auth/confirm` y `/auth/callback` dirigen al acceso nuevo sin intercambiar tokens de Supabase.

Para aceptar una invitación, el correo principal de la cuenta de Clerk debe estar verificado y coincidir con el destinatario. Consulta [la configuración](clerk-setup.md).

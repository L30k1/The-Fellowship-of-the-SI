"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/config";
import { safeInvitationPath } from "@/modules/team/schemas";
import { authMessage, confirmationUrl } from "@/modules/auth/confirmation";
import { appOrigin } from "@/modules/auth/origin";

const credentials = z.object({ email: z.email(), password: z.string().min(8).max(128) });
export async function authenticate(form: FormData) {
  const next = safeInvitationPath(form.get("next"));
  const messagePath = (message: string) => `/acceso?${new URLSearchParams({ mensaje: message, ...(next ? { next } : {}) })}`;
  if (!isConfigured()) redirect("/acceso?mensaje=Configura%20primero%20la%20conexión%20con%20Supabase.");
  const intent = form.get("intent");
  if (!["register", "login", "resend"].includes(String(intent))) redirect(messagePath("Selecciona una opción de acceso válida."));
  let emailRedirectTo: string | undefined;
  if (intent === "register" || intent === "resend") {
    try { emailRedirectTo = confirmationUrl(await appOrigin(), next); }
    catch { redirect(messagePath("No se pudo preparar el correo. Revisa APP_URL o la dirección pública del servicio en Render.")); }
  }
  const client = await createClient();
  if (intent === "resend") {
    const email = z.string().trim().toLowerCase().pipe(z.email().max(254)).safeParse(form.get("email"));
    if (!email.success) redirect(messagePath("Escribe el correo de la cuenta para reenviar su confirmación."));
    const { error } = await client.auth.resend({ type: "signup", email: email.data, options: { emailRedirectTo } });
    if (error && ["over_email_send_rate_limit", "over_request_rate_limit"].includes(error.code ?? "")) redirect(messagePath(authMessage(error.code)));
    if (error && error.code !== "user_not_found") redirect(messagePath("No pudimos solicitar el correo de confirmación. Intenta más tarde o revisa la configuración de correo de Supabase."));
    redirect(messagePath("Si esta cuenta tiene la confirmación pendiente, recibirás un correo nuevo. Usa el enlace más reciente y vuelve a tu invitación."));
  }
  const parsed = credentials.safeParse({ email: String(form.get("email") ?? "").trim().toLowerCase(), password: form.get("password") });
  if (!parsed.success) redirect(messagePath("Revisa el correo y la contraseña de al menos 8 caracteres."));
  if (intent === "register") {
    const { data, error } = await client.auth.signUp({ ...parsed.data, options: { emailRedirectTo } });
    if (error) redirect(messagePath(authMessage(error.code)));
    if (data.session) redirect(next ?? "/perfil");
    redirect(messagePath("Revisa el correo y abre el enlace más reciente para confirmar tu cuenta. Después podrás continuar con tu invitación o perfil."));
  }
  const { error } = await client.auth.signInWithPassword(parsed.data);
  if (error) redirect(messagePath(authMessage(error.code)));
  redirect(next ?? "/proyectos");
}
export async function signOut(form: FormData) {
  const next = safeInvitationPath(form.get("next"));
  const client = await createClient();
  await client.auth.signOut();
  redirect(next ? `/acceso?next=${encodeURIComponent(next)}` : "/acceso");
}

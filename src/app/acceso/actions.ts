"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/config";
import { safeInvitationPath } from "@/modules/team/schemas";

const credentials = z.object({ email: z.email(), password: z.string().min(8).max(128) });
export async function authenticate(form: FormData) {
  const next = safeInvitationPath(form.get("next"));
  const messagePath = (message: string) => `/acceso?${new URLSearchParams({ mensaje: message, ...(next ? { next } : {}) })}`;
  if (!isConfigured()) redirect("/acceso?mensaje=Configura%20primero%20la%20conexión%20con%20Supabase.");
  const parsed = credentials.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect(messagePath("Revisa el correo y la contraseña de al menos 8 caracteres."));
  const client = await createClient();
  if (form.get("intent") === "register") {
    const { data, error } = await client.auth.signUp(parsed.data);
    if (error) redirect(messagePath("No se pudo crear la cuenta. Revisa los datos o intenta más tarde."));
    if (data.session) redirect(next ?? "/perfil");
    redirect(messagePath("Revisa tu correo para confirmar la cuenta y después regresa a esta pestaña para iniciar sesión."));
  }
  const { error } = await client.auth.signInWithPassword(parsed.data);
  if (error) redirect(messagePath("No se pudo iniciar sesión. Revisa tus datos o intenta más tarde."));
  redirect(next ?? "/proyectos");
}
export async function signOut(form: FormData) {
  const next = safeInvitationPath(form.get("next"));
  const client = await createClient();
  await client.auth.signOut();
  redirect(next ? `/acceso?next=${encodeURIComponent(next)}` : "/acceso");
}

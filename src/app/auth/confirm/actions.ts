"use server";
import { redirect } from "next/navigation";
import { isConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { confirmEmailToken, safeAuthDestination } from "@/modules/auth/confirmation";
import { appOrigin } from "@/modules/auth/origin";

export async function confirmEmail(_previous: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (!isConfigured()) return { error: "La conexión con el espacio de trabajo no está configurada." };
  let origin;
  try { origin = await appOrigin(); } catch { return { error: "Revisa la configuración de la dirección pública de Render." }; }
  const next = safeAuthDestination(form.get("next"), origin);
  const client = await createClient();
  const result = await confirmEmailToken(Object.fromEntries(form), params => client.auth.verifyOtp(params));
  if (result.error) return { error: result.error };
  redirect(next);
}

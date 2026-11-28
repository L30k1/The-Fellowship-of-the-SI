"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/config";

const credentials = z.object({ email: z.email(), password: z.string().min(8).max(128) });
export async function authenticate(form: FormData) {
  if (!isConfigured()) redirect("/acceso?mensaje=Configura%20primero%20la%20conexión%20con%20Supabase.");
  const parsed = credentials.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/acceso?mensaje=Revisa%20el%20correo%20y%20la%20contraseña%20de%20al%20menos%208%20caracteres.");
  const client = await createClient();
  if (form.get("intent") === "register") {
    const { data, error } = await client.auth.signUp(parsed.data);
    if (error) redirect("/acceso?mensaje=No%20se%20pudo%20crear%20la%20cuenta.%20Revisa%20los%20datos%20o%20intenta%20más%20tarde.");
    if (data.session) redirect("/perfil");
    redirect("/acceso?mensaje=Revisa%20tu%20correo%20para%20confirmar%20la%20cuenta%20y%20después%20inicia%20sesión.");
  }
  const { error } = await client.auth.signInWithPassword(parsed.data);
  if (error) redirect("/acceso?mensaje=No%20se%20pudo%20iniciar%20sesión.%20Revisa%20tus%20datos%20o%20intenta%20más%20tarde.");
  redirect("/proyectos");
}
export async function signOut() {
  const client = await createClient();
  await client.auth.signOut();
  redirect("/acceso");
}

"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { profileSchema } from "@/modules/profiles/schemas";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export async function deleteAccount(_previous: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const { client } = await requireUser();
  if (form.get("confirmation") !== "BORRAR MI CUENTA") return { error: "Escribe BORRAR MI CUENTA para confirmar." };
  const { data: files, error: filesError } = await client.rpc("account_deletion_files");
  if (filesError) return { error: ["PGRST202", "42883"].includes(filesError.code) ? "Aplica la quinta migración en Supabase para habilitar el borrado de cuentas." : "No se pudo preparar el borrado de la cuenta. Intenta de nuevo." };
  if (files?.length) {
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (!secret) return { error: "El administrador debe configurar la conexión de servidor para borrar tus archivos antes de eliminar la cuenta." };
    const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const buckets = new Map<string, string[]>();
    for (const file of files as { bucket_id: string; name: string }[]) buckets.set(file.bucket_id, [...(buckets.get(file.bucket_id) ?? []), file.name]);
    for (const [bucket, paths] of buckets) for (let offset = 0; offset < paths.length; offset += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(offset, offset + 100));
      if (error) return { error: "No se pudieron borrar todos tus archivos. La cuenta sigue activa; vuelve a intentar para completar el borrado." };
    }
  }
  const { error } = await client.rpc("delete_my_account", { confirmation: "BORRAR MI CUENTA" });
  if (error) return { error: error.message.includes("ACCOUNT_FILES_REMAIN") ? "Quedan archivos por borrar. Reintenta para completar el borrado de la cuenta." : "No se pudo completar el borrado de la cuenta. Intenta de nuevo." };
  await client.auth.signOut({ scope: "local" });
  revalidatePath("/", "layout");
  redirect("/acceso?mensaje=Tu%20cuenta%20se%20borró%20definitivamente.");
}

export async function saveProfile(form: FormData) {
  const { client, user } = await requireUser();
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/perfil?mensaje=Revisa%20los%20datos%20del%20perfil.");
  const { error } = await client.from("profiles").upsert({ id: user.id, ...parsed.data });
  if (error) redirect("/perfil?mensaje=No%20se%20pudo%20guardar%20el%20perfil.");
  revalidatePath("/perfil");
  redirect("/perfil?mensaje=Perfil%20actualizado.");
}

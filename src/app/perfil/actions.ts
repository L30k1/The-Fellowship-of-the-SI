"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { profileSchema } from "@/modules/profiles/schemas";

export async function saveProfile(form: FormData) {
  const { client, user } = await requireUser();
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/perfil?mensaje=Revisa%20los%20datos%20del%20perfil.");
  const { error } = await client.from("profiles").upsert({ id: user.id, ...parsed.data });
  if (error) redirect("/perfil?mensaje=No%20se%20pudo%20guardar%20el%20perfil.");
  revalidatePath("/perfil");
  redirect("/perfil?mensaje=Perfil%20actualizado.");
}

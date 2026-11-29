"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { profileSchema } from "@/modules/profiles/schemas";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { deleteClerkAccountData } from "@/modules/auth/delete-clerk-account";

export async function deleteAccount(_previous: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (form.get("confirmation") !== "BORRAR MI CUENTA") return { error: "Escribe BORRAR MI CUENTA para confirmar." };
  const session = await auth();
  if (!session.userId) redirect("/sign-in");
  const issuer = session.sessionClaims?.iss;
  if (typeof issuer !== "string") return { error: "No se pudo verificar tu sesión." };
  // Do not provision an identity here: a retry must work after database cleanup.
  try {
    await deleteClerkAccountData(session.userId, issuer);
    await (await clerkClient()).users.deleteUser(session.userId);
  } catch (error) {
    if (!(isClerkAPIResponseError(error) && error.status === 404)) {
      return { error: "No se pudo completar el borrado. Reintenta para terminar de eliminar tu cuenta y archivos." };
    }
  }
  revalidatePath("/", "layout");
  redirect("/sign-in");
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

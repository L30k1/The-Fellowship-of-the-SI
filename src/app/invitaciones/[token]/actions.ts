"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isConfigured } from "@/lib/config";
import { requireUser } from "@/lib/session";
import { auth } from "@clerk/nextjs/server";
import { invitationTokenSchema, teamError, type TeamActionState } from "@/modules/team/schemas";

export async function acceptInvitation(_previous: TeamActionState, form: FormData): Promise<TeamActionState> {
  const token = invitationTokenSchema.safeParse(form.get("token"));
  if (!token.success) return { error: "El enlace de invitación no es válido." };
  if (!isConfigured()) return { error: "La conexión con el espacio de trabajo todavía no está configurada." };
  if (!(await auth()).userId) redirect(`/acceso?next=${encodeURIComponent(`/invitaciones/${token.data}`)}`);
  const { client } = await requireUser(true);
  const { data, error } = await client.rpc("accept_project_invitation", { invitation_token: token.data });
  if (error) return { error: teamError(error.message, error.code) };
  if (typeof data !== "string") return { error: "No se pudo aceptar la invitación." };
  revalidatePath("/proyectos");
  revalidatePath(`/proyectos/${data}`);
  redirect(`/proyectos/${data}`);
}

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema, teamError, type TeamActionState } from "@/modules/team/schemas";

export async function acceptInvitation(_previous: TeamActionState, form: FormData): Promise<TeamActionState> {
  const token = invitationTokenSchema.safeParse(form.get("token"));
  if (!token.success) return { error: "El enlace de invitación no es válido." };
  if (!isConfigured()) return { error: "La conexión con el espacio de trabajo todavía no está configurada." };
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect(`/acceso?next=${encodeURIComponent(`/invitaciones/${token.data}`)}`);
  const { data, error } = await client.rpc("accept_project_invitation", { invitation_token: token.data });
  if (error) return { error: teamError(error.message, error.code) };
  if (typeof data !== "string") return { error: "No se pudo aceptar la invitación." };
  revalidatePath("/proyectos");
  revalidatePath(`/proyectos/${data}`);
  redirect(`/proyectos/${data}`);
}

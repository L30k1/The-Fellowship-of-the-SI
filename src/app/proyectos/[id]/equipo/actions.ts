"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { invitationSchema, memberRoleSchema, teamError, type TeamActionState } from "@/modules/team/schemas";

export async function manageTeam(projectId: string, _previous: TeamActionState, form: FormData): Promise<TeamActionState> {
  if (!z.uuid().safeParse(projectId).success) return { error: "El proyecto no es válido." };
  const { client, user } = await requireUser();
  const { data: membership, error } = await client.from("project_members").select("role")
    .eq("project_id", projectId).eq("user_id", user.id).maybeSingle();
  if (error || membership?.role !== "leader") return { error: "Solo el líder puede gestionar el equipo." };

  const operation = form.get("operation");
  if (operation === "invite") {
    const parsed = invitationSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: "Revisa el correo y el rol de la invitación." };
    const { data, error: inviteError } = await client.rpc("create_project_invitation", {
      target_project: projectId, invite_email: parsed.data.email, invite_role: parsed.data.role,
    });
    if (inviteError) return { error: teamError(inviteError.message, inviteError.code) };
    const invitation = data?.[0];
    if (!invitation) return { error: "No se pudo generar el enlace de invitación." };
    revalidatePath(`/proyectos/${projectId}`);
    return {
      message: "Invitación creada. Copia el enlace y compártelo con la persona invitada.",
      invitationId: invitation.invitation_id,
      invitationPath: `/invitaciones/${invitation.token}`,
    };
  }

  let result;
  let message;
  if (operation === "revoke") {
    const id = z.uuid().safeParse(form.get("invitationId"));
    if (!id.success) return { error: "La invitación no es válida." };
    // Verifica también que el identificador pertenece al proyecto mostrado.
    const { data: invitation } = await client.from("project_invitations").select("id")
      .eq("id", id.data).eq("project_id", projectId).maybeSingle();
    if (!invitation) return { error: "La invitación no está disponible." };
    result = await client.rpc("revoke_project_invitation", { target_invitation: id.data });
    message = "Invitación revocada. El enlace ya no permite incorporarse.";
  } else if (operation === "role") {
    const parsed = memberRoleSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: "Selecciona un integrante y un rol válidos." };
    result = await client.rpc("set_project_member_role", {
      target_project: projectId, target_user: parsed.data.userId, new_role: parsed.data.role,
    });
    message = "Rol actualizado.";
  } else if (operation === "approval") {
    const approval = z.enum(["leader", "supervisor"]).safeParse(form.get("approval"));
    if (!approval.success) return { error: "Selecciona quién otorga la aprobación final." };
    result = await client.rpc("set_project_approval", { target_project: projectId, approval: approval.data });
    message = "Aprobación final actualizada.";
  } else return { error: "La operación no es válida." };

  if (result.error) return { error: teamError(result.error.message, result.error.code) };
  revalidatePath(`/proyectos/${projectId}`);
  return { message };
}

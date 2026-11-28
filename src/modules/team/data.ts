import "server-only";
import { requireUser } from "@/lib/session";
import type { ProjectRole } from "@/modules/projects/rules";
import { cache } from "react";

export type TeamMember = { user_id: string; role: ProjectRole; name: string; skills: string[] };
export type TeamInvitation = {
  id: string; email: string; role: "member" | "supervisor";
  expires_at: string; accepted_at: string | null; revoked_at: string | null;
};

export const getProjectTeam = cache(async function getProjectTeam(projectId: string, viewerRole: ProjectRole) {
  const { client } = await requireUser();
  const { data: memberships, error } = await client.from("project_members")
    .select("user_id,role").eq("project_id", projectId).order("joined_at");
  if (error) throw new Error("No se pudo cargar el equipo.");
  const rows = (memberships ?? []) as { user_id: string; role: ProjectRole }[];
  const { data: profiles, error: profileError } = await client.from("profiles")
    .select("id,full_name,skills").in("id", rows.map(row => row.user_id));
  if (profileError) throw new Error("No se pudieron cargar los perfiles del equipo.");
  const members: TeamMember[] = rows.map(row => {
    const profile = profiles?.find(item => item.id === row.user_id);
    return { ...row, name: profile?.full_name ?? "Perfil pendiente", skills: profile?.skills ?? [] };
  });
  // También permite detectar si falta la migración para los integrantes.
  const query = client.from("project_invitations")
    .select("id,email,role,expires_at,accepted_at,revoked_at").eq("project_id", projectId)
    .is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  const { data: invitations, error: invitationError } = await query;
  if (invitationError && !["PGRST205", "42P01"].includes(invitationError.code)) {
    throw new Error("No se pudieron cargar las invitaciones.");
  }
  return {
    members,
    invitations: (viewerRole === "leader" ? invitations ?? [] : []) as TeamInvitation[],
    needsMigration: Boolean(invitationError),
  };
});

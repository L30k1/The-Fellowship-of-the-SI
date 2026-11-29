import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import type { ApprovalMode, ProjectRole } from "./rules";

export const getProjectWorkspace = cache(async function getProjectWorkspace(id: string) {
  if (!z.uuid().safeParse(id).success) notFound();
  const { client, user } = await requireUser();
  const [project, membership] = await Promise.all([
    client.from("projects").select("id,name,objective,context,final_approval").eq("id", id).maybeSingle(),
    client.from("project_members").select("role").eq("project_id", id).eq("user_id", user.id).maybeSingle(),
  ]);
  if (project.error || membership.error) throw new Error("No se pudo cargar el proyecto.");
  if (!project.data || !membership.data) notFound();
  return { project: project.data, role: membership.data.role as ProjectRole, approvalMode: project.data.final_approval as ApprovalMode, user };
});

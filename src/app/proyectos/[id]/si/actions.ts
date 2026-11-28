"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { isSIConfigured } from "@/modules/si/config";
import { enqueueSI, scheduleSIRun } from "@/modules/si/schedule";
import { siKindSchema, siError, type SIState } from "@/modules/si/schemas";
import { taskSchema } from "@/modules/tasks/schemas";

export async function useSI(projectId: string, taskId: string | null, _previous: SIState, form: FormData): Promise<SIState> {
  if (!z.uuid().safeParse(projectId).success || (taskId && !z.uuid().safeParse(taskId).success)) return { error: "El contexto no es válido." };
  const { client, user } = await requireUser();
  const { data: membership } = await client.from("project_members").select("role").eq("project_id", projectId).eq("user_id", user.id).maybeSingle();
  if (!membership) return { error: "No tienes acceso a este proyecto." };
  const operation = form.get("operation");
  if (operation === "apply") {
    if (membership.role !== "leader") return { error: "Solo el líder puede aprobar cambios al plan." };
    const id = z.uuid().safeParse(form.get("runId"));
    if (!id.success) return { error: "La propuesta no es válida." };
    const { data: run } = await client.from("si_runs").select("id,kind").eq("id", id.data).eq("project_id", projectId).maybeSingle();
    if (!run) return { error: "La propuesta no está disponible." };
    let amended = null;
    if (run.kind === "plan") {
      const value = form.get("tasks");
      if (typeof value !== "string" || value.length > 200000) return { error: "Revisa las actividades antes de aprobar el plan." };
      try { amended = z.array(taskSchema).min(1).max(15).parse(JSON.parse(value)); }
      catch { return { error: "Revisa los campos de las actividades propuestas: responsable, fecha, horas y requisitos." }; }
    }
    const { error } = await client.rpc("apply_si_run", { target_run: id.data, amended_tasks: amended });
    if (error) return { error: siError(error.message, error.code) };
    revalidatePath(`/proyectos/${projectId}`);
    return { message: "Propuesta aprobada y aplicada al tablero. El cambio quedó registrado." };
  }
  if (!isSIConfigured()) return { error: siError("SI_NOT_CONFIGURED") };
  const kind = siKindSchema.safeParse(form.get("kind"));
  if (operation !== "request" || !kind.success) return { error: "Selecciona una función de la SI." };
  try { await enqueueSI(client, projectId, taskId, kind.data); }
  catch (error) {
    const message = error instanceof Error ? error.message : "";
    return { error: message.startsWith("SI_") ? siError(message) : message || siError("") };
  }
  revalidatePath(`/proyectos/${projectId}`);
  if (taskId) revalidatePath(`/proyectos/${projectId}/tareas/${taskId}`);
  return { message: "Solicitud guardada. La SI está preparando el resultado." };
}

export async function resumeSI(projectId: string, runId: string) {
  if (!isSIConfigured() || !z.uuid().safeParse(projectId).success || !z.uuid().safeParse(runId).success) return;
  const { client, user } = await requireUser();
  const [{ data: run }, { data: membership }] = await Promise.all([
    client.from("si_runs").select("id,requested_by,status,attempts").eq("project_id", projectId).eq("id", runId).maybeSingle(),
    client.from("project_members").select("role").eq("project_id", projectId).eq("user_id", user.id).maybeSingle(),
  ]);
  if (!run || !membership || (run.requested_by !== user.id && membership.role !== "leader") || (run.attempts >= 3 && run.status !== "running") || !["queued", "running", "failed"].includes(run.status)) return;
  if (run.status === "failed") await client.rpc("retry_si_run", { target_run: run.id });
  scheduleSIRun(client, run.id);
}

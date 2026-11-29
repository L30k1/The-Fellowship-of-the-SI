"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { isSIConfigured } from "@/modules/si/config";
import { enqueueSI, scheduleSIRun } from "@/modules/si/schedule";
import { siKindSchema, siError, type SIState } from "@/modules/si/schemas";
import { taskSchema } from "@/modules/tasks/schemas";
import { leaderBriefSchema, leaderBriefMessage } from "@/modules/projects/brief";

export async function useSI(projectId: string, taskId: string | null, _previous: SIState, form: FormData): Promise<SIState> {
  if (!z.uuid().safeParse(projectId).success || (taskId && !z.uuid().safeParse(taskId).success)) return { error: "El contexto no es válido." };
  const { client, user } = await requireUser();
  const { data: membership } = await client.from("project_members").select("role").eq("project_id", projectId).eq("user_id", user.id).maybeSingle();
  if (!membership) return { error: "No tienes acceso a este proyecto." };
  const operation = form.get("operation");
  if (operation === "guided-plan") {
    if (membership.role !== "leader") return { error: "Solo el líder puede definir el contexto del plan." };
    const brief = leaderBriefSchema.safeParse(Object.fromEntries(form));
    if (!brief.success) return { error: "Describe el resultado y los requisitos con al menos 10 caracteres. Revisa la fecha objetivo." };
    const { data: active, error: activeError } = await client.from("si_runs").select("id").eq("project_id", projectId).is("task_id", null)
      .eq("kind", "plan").in("status", ["queued", "running"]).limit(1);
    if (activeError) return { error: siError(activeError.message, activeError.code) };
    if (active?.length) return { error: "La SI ya está preparando un plan. Espera el resultado antes de enviar otra definición." };
    const { error: contextError } = await client.rpc("send_project_message", {
      target_project: projectId, target_task: null, message_body: leaderBriefMessage(brief.data),
    });
    if (contextError) return { error: "No pudimos guardar tus indicaciones. Intenta de nuevo." };
    if (!isSIConfigured()) {
      revalidatePath(`/proyectos/${projectId}`, "layout");
      return { message: "Tus indicaciones están guardadas en la conversación del proyecto. Configura la conexión de la SI para generar las actividades." };
    }
    try { await enqueueSI(client, projectId, null, "plan"); }
    catch { revalidatePath(`/proyectos/${projectId}`, "layout"); return { message: "Tus indicaciones están guardadas.", error: "No pudimos iniciar el plan. Revisa la conexión o los límites de la SI y vuelve a solicitarlo." }; }
    revalidatePath(`/proyectos/${projectId}`, "layout");
    return { message: "La SI está preparando el plan con tus indicaciones. Revisa aquí su propuesta y las preguntas que necesite resolver." };
  }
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
    revalidatePath(`/proyectos/${projectId}`, "layout");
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
  revalidatePath(`/proyectos/${projectId}`, "layout");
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

// Recovery is separate from status polling, so reads do not restart work and
// the client does not queue a Server Action for every run every few seconds.
export async function resumePendingSI(projectId: string, runIds: string[]) {
  const ids = z.array(z.uuid()).min(1).max(3).safeParse(runIds);
  if (!isSIConfigured() || !z.uuid().safeParse(projectId).success || !ids.success) return;
  const { client, user } = await requireUser();
  const [runs, membership] = await Promise.all([
    client.from("si_runs").select("id,requested_by,status,attempts,updated_at").eq("project_id", projectId).in("id", ids.data),
    client.from("project_members").select("role").eq("project_id", projectId).eq("user_id", user.id).maybeSingle(),
  ]);
  if (runs.error || membership.error || !membership.data) return;
  for (const run of runs.data ?? []) {
    if (run.requested_by !== user.id && membership.data.role !== "leader") continue;
    if ((run.status === "queued" && run.attempts < 3) || (run.status === "running" && Date.now() - Date.parse(run.updated_at) >= 5 * 60 * 1000)) scheduleSIRun(client, run.id);
  }
}

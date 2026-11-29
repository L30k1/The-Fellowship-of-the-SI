"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { taskSchema, progressSchema, evidenceSchema, reviewSchema, uploadTypes, maxUploadSize, taskError, type TaskFormState } from "@/modules/tasks/schemas";
import { isSIConfigured } from "@/modules/si/config";
import { enqueueSI } from "@/modules/si/schedule";

export async function saveTask(projectId: string, taskId: string | null, _previous: TaskFormState, form: FormData): Promise<TaskFormState> {
  if (!z.uuid().safeParse(projectId).success || (taskId && !z.uuid().safeParse(taskId).success)) return { error: "El proyecto o la tarea no son válidos." };
  const { client, user } = await requireUser();
  const operation = form.get("operation");
  if (typeof operation !== "string") return { error: "Selecciona una operación válida." };
  const { data: membership, error: membershipError } = await client.from("project_members").select("role").eq("project_id", projectId).eq("user_id", user.id).maybeSingle();
  if (membershipError || !membership) return { error: "No tienes acceso a este proyecto." };
  const revision = z.coerce.number().int().positive().safeParse(form.get("revision"));
  if (operation !== "create" && (!taskId || !revision.success)) return { error: "Actualiza la página antes de guardar la tarea." };
  let changes: Record<string, unknown> = { revision: revision.success ? revision.data : undefined };
  let uploadedPath: string | undefined;

  if (operation === "create" || operation === "edit") {
    if (membership.role !== "leader") return { error: "Solo el líder puede definir las tareas." };
    const parsed = taskSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: "Revisa el título, responsable, fecha, horas, criterios de aceptación y evidencias requeridas." };
    changes = { ...changes, ...parsed.data };
  } else if (operation === "progress") {
    const parsed = progressSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: "Revisa el avance (0 a 99) y explica el bloqueo si seleccionas Atorados." };
    changes = { ...changes, ...parsed.data };
  } else if (operation === "evidence") {
    const label = z.string().trim().min(3).max(160).safeParse(form.get("label"));
    if (!label.success) return { error: "Escribe una descripción para la evidencia." };
    const file = form.get("file");
    if (file instanceof File && file.size > 0) {
      if (!uploadTypes[file.type] || file.size > maxUploadSize) return { error: "Usa una imagen JPG, PNG o WebP, un PDF o un archivo TXT de hasta 10 MB." };
      const { data: task } = await client.from("tasks").select("assignee_id,review_state,status,revision").eq("id", taskId!).eq("project_id", projectId).maybeSingle();
      if (!task || (membership.role !== "leader" && task.assignee_id !== user.id)) return { error: "Solo el responsable o el líder puede entregar evidencias." };
      if (task.status === "done" || !["working", "changes_requested"].includes(task.review_state)) return { error: "La tarea está en revisión o terminada." };
      uploadedPath = `${projectId}/${taskId}/${user.id}/${randomUUID()}.${uploadTypes[file.type]}`;
      const { error } = await client.storage.from("fellowship-evidence").upload(uploadedPath, file, { upsert: false, contentType: file.type });
      if (error) return { error: "No pudimos subir el archivo. Comprueba el tamaño y que aplicaste la tercera migración." };
      changes = { ...changes, label: label.data, storage_path: uploadedPath, file_name: file.name.replace(/[\r\n/\\]/g, "_").slice(0, 160) };
    } else {
      const parsed = evidenceSchema.safeParse({ label: label.data, url: form.get("url") });
      if (!parsed.success) return { error: "Adjunta un archivo o escribe un enlace HTTPS válido, sin credenciales en la dirección." };
      changes = { ...changes, ...parsed.data };
    }
  } else if (operation === "review") {
    const parsed = reviewSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: "Para solicitar cambios explica el motivo con al menos 10 caracteres." };
    changes = { ...changes, ...parsed.data };
  } else if (operation === "reopen") {
    const reason = z.string().trim().min(10).max(2000).safeParse(form.get("reason"));
    if (!reason.success) return { error: "Explica por qué reabres la tarea (al menos 10 caracteres)." };
    changes.reason = reason.data;
  } else if (operation !== "submit") return { error: "La operación no es válida." };

  const { data, error } = await client.rpc("mutate_task", { target_project: projectId, target_task: taskId, operation, changes });
  if (error) {
    if (uploadedPath) await client.storage.from("fellowship-evidence").remove([uploadedPath]);
    return { error: taskError(error.message, error.code) };
  }
  if (taskId && isSIConfigured()) {
    if (operation === "submit") await enqueueSI(client, projectId, taskId, "review").catch(() => null);
    if (operation === "progress" && changes.status === "blocked") await enqueueSI(client, projectId, taskId, "unblock").catch(() => null);
  }
  revalidatePath(`/proyectos/${projectId}`, "layout");
  if (taskId) revalidatePath(`/proyectos/${projectId}/tareas/${taskId}`);
  if (operation === "create" && typeof data === "string") redirect(`/proyectos/${projectId}/tareas/${data}`);
  const messages: Record<string, string> = {
    edit: "Definición actualizada. La entrega deberá revisarse con estos requisitos.", progress: "Avance guardado.",
    evidence: "Evidencia adjuntada.", submit: "Entrega enviada. Está pendiente de revisión de la SI.",
    review: "Revisión registrada.", reopen: "Tarea reabierta. Se requerirá una nueva revisión de la entrega.",
  };
  return { message: messages[operation] ?? "Cambio guardado." };
}

export async function sendMessage(projectId: string, taskId: string | null, _previous: TaskFormState, form: FormData): Promise<TaskFormState> {
  if (!z.uuid().safeParse(projectId).success || (taskId && !z.uuid().safeParse(taskId).success)) return { error: "El canal no es válido." };
  const { client } = await requireUser();
  const body = z.string().trim().min(1).max(4000).safeParse(form.get("body"));
  if (!body.success) return { error: "Escribe un mensaje de hasta 4000 caracteres." };
  const { error } = await client.rpc("send_project_message", { target_project: projectId, target_task: taskId, message_body: body.data });
  if (error) return { error: taskError(error.message, error.code) };
  if (isSIConfigured()) await enqueueSI(client, projectId, null, "audit").catch(() => null);
  revalidatePath(`/proyectos/${projectId}`, "layout");
  if (taskId) revalidatePath(`/proyectos/${projectId}/tareas/${taskId}`);
  return { message: "Mensaje enviado." };
}

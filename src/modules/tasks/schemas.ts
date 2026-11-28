import { z } from "zod";

export const taskSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(5000),
  acceptance_criteria: z.string().trim().min(10).max(5000),
  evidence_requirements: z.string().trim().min(5).max(2000),
  assignee_id: z.uuid(),
  due_date: z.iso.date(),
  estimated_hours: z.coerce.number().positive().max(10000),
});
export const progressSchema = z.object({
  status: z.enum(["pending", "in_progress", "blocked"]),
  progress: z.coerce.number().int().min(0).max(99),
  block_reason: z.string().trim().max(2000),
}).refine(value => value.status !== "blocked" || value.block_reason.length >= 5);
export const evidenceSchema = z.object({
  label: z.string().trim().min(3).max(160),
  url: z.url().max(2048).refine(value => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  }),
});
export const reviewSchema = z.object({
  approved: z.enum(["true", "false"]).transform(value => value === "true"),
  notes: z.string().trim().max(10000),
}).refine(value => value.approved || value.notes.length >= 10);
export const uploadTypes: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf", "text/plain": "txt",
};
export const maxUploadSize = 10 * 1024 * 1024;
export const statusLabels = { pending: "Pendientes", in_progress: "En desarrollo", blocked: "Atorados", done: "Terminado" };
export const reviewLabels = {
  working: "En ejecución", si_pending: "Revisión de la SI pendiente", leader_pending: "Revisión del líder pendiente",
  supervisor_pending: "Revisión del supervisor pendiente", changes_requested: "Cambios solicitados", approved: "Entrega aprobada",
};
export type TaskStatus = keyof typeof statusLabels;
export type ReviewState = keyof typeof reviewLabels;
export type TaskFormState = { error?: string; message?: string };

export function taskError(message: string, code?: string) {
  const errors: Record<string, string> = {
    PROJECT_ACCESS_REQUIRED: "No tienes acceso a este proyecto.", LEADER_REQUIRED: "Solo el líder puede realizar esta acción.",
    ASSIGNEE_REQUIRED: "El responsable debe pertenecer al equipo del proyecto.", TASK_UNAVAILABLE: "La tarea no está disponible.",
    TASK_CHANGED: "La tarea cambió mientras trabajabas. Actualiza la página y revisa los datos antes de guardar.",
    TASK_OWNER_REQUIRED: "Solo el responsable o el líder puede actualizar esta tarea.", TASK_FINISHED: "El líder debe reabrir la tarea antes de modificarla.",
    TASK_UNDER_REVIEW: "La entrega está en revisión. El líder puede reabrirla si necesita cambios.",
    BLOCK_REASON_REQUIRED: "Explica el bloqueo con al menos 5 caracteres.", INVALID_PROGRESS: "Selecciona un estado y un avance entre 0 y 99.",
    EVIDENCE_REQUIRED: "Adjunta al menos una evidencia antes de enviar la entrega.", TASK_BLOCKED: "Resuelve el bloqueo y cambia a En desarrollo antes de enviar la entrega.",
    REVIEW_NOT_ALLOWED: "Esta revisión todavía no te corresponde.", REASON_REQUIRED: "Explica el motivo con al menos 10 caracteres.",
    EVIDENCE_UNAVAILABLE: "El archivo no está disponible o no corresponde a esta tarea.",
  };
  if (["PGRST202", "PGRST205", "42P01"].includes(code ?? "")) return "Aplica la tercera migración en Supabase para habilitar el trabajo del proyecto.";
  return errors[message] ?? "No pudimos guardar el cambio. Revisa los datos e intenta de nuevo.";
}

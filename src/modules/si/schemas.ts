import { z } from "zod";

export const siKindSchema = z.enum(["plan", "assign", "summary", "unblock", "audit", "review"]);
export type SIKind = z.infer<typeof siKindSchema>;
export const siKindLabels: Record<SIKind, string> = {
  plan: "Plan de actividades", assign: "Propuesta de asignaciones", summary: "Resumen ejecutivo",
  unblock: "Recomendaciones de desbloqueo", audit: "Decisiones y propuestas de cambio", review: "Revisión de la entrega",
};
const draftTask = z.strictObject({
  title: z.string().min(3).max(160), description: z.string().max(5000),
  acceptance_criteria: z.string().min(10).max(5000), evidence_requirements: z.string().min(5).max(2000),
  assignee_id: z.uuid(), due_date: z.iso.date(), estimated_hours: z.number().positive().max(10000),
  rationale: z.string().max(1000),
});
const changes = z.strictObject({
  title: z.string().min(3).max(160).nullable(), description: z.string().max(5000).nullable(),
  acceptance_criteria: z.string().min(10).max(5000).nullable(), evidence_requirements: z.string().min(5).max(2000).nullable(),
  assignee_id: z.uuid().nullable(), due_date: z.iso.date().nullable(), estimated_hours: z.number().positive().max(10000).nullable(),
});
export const siOutputSchema = z.strictObject({
  summary: z.string().min(10).max(3000),
  tasks: z.array(draftTask).max(15),
  proposals: z.array(z.strictObject({ task_id: z.uuid(), changes, reason: z.string().min(5).max(1000), source_message_ids: z.array(z.uuid()).max(20) })).max(10),
  decisions: z.array(z.strictObject({ text: z.string().min(3).max(1000), source_message_ids: z.array(z.uuid()).min(1).max(20) })).max(20),
  recommendations: z.array(z.string().min(5).max(1000)).max(10),
  review: z.strictObject({
    approved: z.boolean(), notes: z.string().min(10).max(6000),
    checks: z.array(z.strictObject({ requirement: z.string().min(3).max(1000), outcome: z.enum(["met", "missing", "uncertain"]), evidence_ids: z.array(z.uuid()).max(10) })).min(1).max(20),
  }).nullable(),
});
export type SIOutput = z.infer<typeof siOutputSchema>;
export type SIDraftTask = z.infer<typeof draftTask>;
export type SIManifest = { task_revisions: Record<string, number>; message_ids: string[]; member_ids: string[] };
export type SIState = { error?: string; message?: string };

export function normalizeSIText(value: unknown): unknown {
  if (typeof value === "string") return value.replace(/inteligencia\s+artificial|artificial\s+intelligence|\b(?:I[A]|A[I])\b/gi, "SI");
  if (Array.isArray(value)) return value.map(normalizeSIText);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeSIText(item)]));
  return value;
}

export function validateSIResult(raw: unknown, kind: SIKind, manifest: SIManifest, inspectedEvidence: string[] = []) {
  const result = siOutputSchema.parse(normalizeSIText(raw));
  const sources = new Set(manifest.message_ids);
  for (const decision of result.decisions) if (decision.source_message_ids.some(id => !sources.has(id))) throw new Error("SI_INVALID_OUTPUT");
  if (kind !== "plan" && result.tasks.length) throw new Error("SI_INVALID_OUTPUT");
  for (const task of result.tasks) if (!manifest.member_ids.includes(task.assignee_id)) throw new Error("SI_INVALID_OUTPUT");
  if (!["audit", "assign"].includes(kind) && result.proposals.length) throw new Error("SI_INVALID_OUTPUT");
  const taskIds = new Set<string>();
  for (const proposal of result.proposals) {
    if (!(proposal.task_id in manifest.task_revisions) || taskIds.has(proposal.task_id)) throw new Error("SI_INVALID_OUTPUT");
    taskIds.add(proposal.task_id);
    if (proposal.changes.assignee_id && !manifest.member_ids.includes(proposal.changes.assignee_id)) throw new Error("SI_INVALID_OUTPUT");
    if (!Object.values(proposal.changes).some(value => value !== null)) throw new Error("SI_INVALID_OUTPUT");
    if (kind === "audit" && (!proposal.source_message_ids.length || proposal.source_message_ids.some(id => !sources.has(id)))) throw new Error("SI_INVALID_OUTPUT");
  }
  if (kind === "review") {
    if (!result.review) throw new Error("SI_INVALID_OUTPUT");
    const inspected = new Set(inspectedEvidence);
    for (const check of result.review.checks) if (check.evidence_ids.some(id => !inspected.has(id))) throw new Error("SI_INVALID_OUTPUT");
    if (result.review.approved && (!inspected.size || result.review.checks.some(check => check.outcome !== "met" || !check.evidence_ids.length))) {
      result.review.approved = false;
      result.review.notes = "No hay evidencias inspeccionadas suficientes para confirmar todos los requisitos. Adjunta documentos o imágenes que permitan comprobar la entrega. " + result.review.notes;
      result.review.notes = result.review.notes.slice(0, 6000);
    }
  } else if (result.review !== null) throw new Error("SI_INVALID_OUTPUT");
  return result;
}

export function siError(message: string, code?: string) {
  const errors: Record<string, string> = {
    SI_NOT_CONFIGURED: "La conexión de la SI está pendiente. El líder debe configurarla en Render.",
    SI_AUTH_ERROR: "La credencial de la SI no fue aceptada. Revisa su configuración en Render.",
    SI_PRECONDITION_ERROR: "Gemini no puede procesar solicitudes con la configuración actual de la cuenta. El administrador debe revisar los requisitos y la facturación del proyecto de Google.",
    SI_SCHEMA_ERROR: "Gemini rechazó el formato de respuesta solicitado. Actualiza el despliegue con la corrección del esquema de la SI antes de reintentar.",
    SI_REQUEST_ERROR: "Gemini rechazó la solicitud (400). Revisa que SI_MODEL admita generateContent y respuestas estructuradas, y que esté desplegada la última versión de la integración.",
    SI_PROVIDER_ERROR: "El proveedor de la SI devolvió un error inesperado. Reintenta más tarde; si persiste, el administrador debe revisar los registros del servidor.",
    SI_CONTEXT_ERROR: "No se pudo cargar el contexto del proyecto para la SI. Revisa la conexión y los permisos de Supabase.",
    SI_SERVER_CONFIG: "No se pudo procesar la solicitud de SI en Supabase. Revisa SUPABASE_SECRET_KEY y las migraciones de la SI.",
    SI_QUOTA_ERROR: "El proveedor no tiene cuota disponible. Revisa el saldo y los límites de la API.",
    SI_CREDIT_ERROR: "La cuenta de la SI no tiene saldo disponible en la API. El administrador debe revisar la facturación del proveedor antes de reintentar.",
    SI_SPEND_ERROR: "La cuenta o el proyecto del proveedor alcanzó su límite de gasto. El administrador debe revisar ese límite antes de reintentar.",
    SI_USAGE_ERROR: "La cuenta del proveedor alcanzó su límite autorizado de uso. El administrador debe revisar los límites de la API.",
    SI_MODEL_ERROR: "El modelo configurado para la SI no está disponible para esta cuenta. Revisa SI_MODEL y su acceso en el proveedor.",
    SI_RATE_ERROR: "La cuenta de la SI alcanzó un límite de solicitudes o de tokens del proveedor (429). Espera antes de reintentar; si ocurre desde la primera solicitud, el administrador debe revisar los límites del modelo en la cuenta de la API.",
    SI_BUSY_ERROR: "El modelo de la SI está temporalmente ocupado. La aplicación respetará el tiempo de espera indicado por el proveedor.",
    SI_TIMEOUT: "La SI tardó más de lo esperado. Puedes reintentar la solicitud.",
    SI_INVALID_OUTPUT: "La respuesta no pasó la validación. Puedes reintentar sin aplicar cambios al proyecto.",
    SI_REFUSAL: "La SI no pudo atender esta solicitud con el contexto disponible.",
    SI_DAILY_LIMIT: "El proyecto alcanzó el límite de 50 solicitudes en 24 horas.",
    SI_RATE_LIMIT: "Espera un minuto antes de solicitar más análisis.",
    SI_PROPOSAL_UNAVAILABLE: "La propuesta ya se aplicó o no está disponible.",
    TASK_CHANGED: "Una actividad cambió desde el análisis. Solicita una propuesta nueva.",
    PROJECT_ACCESS_REQUIRED: "No tienes acceso a este proyecto.", LEADER_REQUIRED: "Solo el líder puede realizar esta acción.",
    REVIEW_NOT_ALLOWED: "La entrega debe estar pendiente de revisión y debes ser su responsable o el líder.",
    TASK_NOT_BLOCKED: "Esta actividad no tiene un bloqueo activo.",
    SI_RETRY_LIMIT: "Se agotaron los tres intentos. Crea una solicitud nueva después de corregir la causa.",
  };
  if (["PGRST202", "PGRST205", "42P01"].includes(code ?? "")) return "Aplica la cuarta migración en Supabase para habilitar la SI.";
  return errors[message] ?? "No se pudo completar el análisis de la SI. Puedes volver a intentarlo.";
}

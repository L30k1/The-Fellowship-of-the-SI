import "server-only";
import { requireUser } from "@/lib/session";
import type { SIKind, SIManifest, SIOutput } from "./schemas";
import { cache } from "react";

export type SIRun = {
  id: string; requested_by: string | null; kind: SIKind; task_id: string | null;
  status: "queued" | "running" | "completed" | "failed" | "applied";
  result: SIOutput | null; input_manifest: SIManifest; error_message: string | null;
  attempts: number; created_at: string;
};
export const getSIRuns = cache(async function getSIRuns(projectId: string, taskId: string | null) {
  const { client } = await requireUser();
  let query = client.from("si_runs").select("id,requested_by,kind,task_id,status,result,input_manifest,error_message,attempts,created_at").eq("project_id", projectId);
  query = taskId ? query.eq("task_id", taskId) : query.is("task_id", null);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(8);
  if (error && ["PGRST205", "42P01"].includes(error.code)) return { runs: [] as SIRun[], sources: [], needsMigration: true };
  if (error) throw new Error("No se pudo cargar el espacio de la SI.");
  let runs = (data ?? []) as SIRun[];
  if (!taskId) {
    // El plan que debe revisar el líder no desaparece tras nuevos análisis del chat.
    const [plan, proposals] = await Promise.all([
      client.from("si_runs").select("id,requested_by,kind,task_id,status,result,input_manifest,error_message,attempts,created_at")
        .eq("project_id", projectId).is("task_id", null).eq("kind", "plan").in("status", ["queued", "running", "completed"]).order("created_at", { ascending: false }).limit(1),
      client.from("si_runs").select("id,requested_by,kind,task_id,status,result,input_manifest,error_message,attempts,created_at")
        .eq("project_id", projectId).is("task_id", null).in("kind", ["assign", "audit"]).eq("status", "completed").order("created_at", { ascending: false }).limit(6),
    ]);
    if (plan.error || proposals.error) throw new Error("No se pudieron cargar las propuestas de la SI.");
    runs = [...new Map([...(plan.data ?? []), ...runs, ...(proposals.data ?? [])].map(run => [run.id, run])).values()] as SIRun[];
  }
  const sourceIds = [...new Set(runs.flatMap(run => [
    ...(run.result?.decisions.flatMap(decision => decision.source_message_ids) ?? []),
    ...(run.result?.proposals.flatMap(proposal => proposal.source_message_ids) ?? []),
  ]))];
  const { data: sources, error: sourceError } = sourceIds.length ? await client.from("project_messages").select("id,body,task_id").eq("project_id", projectId).in("id", sourceIds) : { data: [], error: null };
  if (sourceError) throw new Error("No se pudieron consultar los mensajes de origen.");
  return { runs, sources: (sources ?? []) as { id: string; body: string; task_id: string | null }[], needsMigration: false };
});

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
  // Independent reads share one network stage instead of loading the recent
  // results before starting the pinned plan and proposal queries.
  const [recent, plan, proposals] = await Promise.all([
    query.order("created_at", { ascending: false }).limit(8),
    !taskId ? client.from("si_runs").select("id,requested_by,kind,task_id,status,result,input_manifest,error_message,attempts,created_at")
      .eq("project_id", projectId).is("task_id", null).eq("kind", "plan").in("status", ["queued", "running", "completed"]).order("created_at", { ascending: false }).limit(1) : Promise.resolve({ data: [], error: null }),
    !taskId ? client.from("si_runs").select("id,requested_by,kind,task_id,status,result,input_manifest,error_message,attempts,created_at")
      .eq("project_id", projectId).is("task_id", null).in("kind", ["assign", "audit"]).eq("status", "completed").order("created_at", { ascending: false }).limit(6) : Promise.resolve({ data: [], error: null }),
  ]);
  if (recent.error && ["PGRST205", "42P01"].includes(recent.error.code)) return { runs: [] as SIRun[], sources: [], needsMigration: true };
  if (recent.error || plan.error || proposals.error) throw new Error("No se pudo cargar el espacio de la SI.");
  const runs = [...new Map([...(plan.data ?? []), ...(recent.data ?? []), ...(proposals.data ?? [])].map(run => [run.id, run])).values()] as SIRun[];
  const sourceIds = [...new Set(runs.flatMap(run => [
    ...(run.result?.decisions.flatMap(decision => decision.source_message_ids) ?? []),
    ...(run.result?.proposals.flatMap(proposal => proposal.source_message_ids) ?? []),
  ]))];
  const { data: sources, error: sourceError } = sourceIds.length ? await client.from("project_messages").select("id,body,task_id").eq("project_id", projectId).in("id", sourceIds) : { data: [], error: null };
  if (sourceError) throw new Error("No se pudieron consultar los mensajes de origen.");
  return { runs, sources: (sources ?? []) as { id: string; body: string; task_id: string | null }[], needsMigration: false };
});

// The overview only needs to know whether a pending plan has activities.
// Fetch its first title, not every analysis, task draft, manifest, and source.
export const getPendingSIPlan = cache(async function getPendingSIPlan(projectId: string) {
  const { client } = await requireUser();
  const { data, error } = await client.from("si_runs")
    .select("id,status,first_title:result->tasks->0->>title")
    .eq("project_id", projectId).is("task_id", null).eq("kind", "plan")
    .in("status", ["queued", "running", "completed"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error && ["PGRST205", "42P01"].includes(error.code)) return undefined;
  if (error) throw new Error("No se pudo consultar el plan pendiente.");
  return data ? { id: data.id as string, status: data.status as string, taskCount: data.first_title ? 1 : 0 } : undefined;
});

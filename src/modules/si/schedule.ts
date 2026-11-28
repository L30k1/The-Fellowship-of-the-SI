import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSIConfigured } from "./config";
import { processSIRun } from "./worker";
import { siError, type SIKind } from "./schemas";

export function scheduleSIRun(client: SupabaseClient, runId: string) {
  after(async () => {
    try { await processSIRun(runId); }
    catch { await client.rpc("mark_si_unavailable", { target_run: runId }); }
  });
}

export async function enqueueSI(client: SupabaseClient, projectId: string, taskId: string | null, kind: SIKind) {
  if (!isSIConfigured()) throw new Error("SI_NOT_CONFIGURED");
  const { data, error } = await client.rpc("request_si_run", { target_project: projectId, target_task: taskId, run_kind: kind });
  if (error) throw new Error(siError(error.message, error.code));
  if (typeof data !== "string") throw new Error("SI_SERVER_CONFIG");
  scheduleSIRun(client, data);
  return data;
}

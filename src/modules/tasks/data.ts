import "server-only";
import { requireUser } from "@/lib/session";
import type { TaskStatus, ReviewState } from "./schemas";
import type { ApprovalMode } from "@/modules/projects/rules";
import { cache } from "react";

export type Task = {
  id: string; project_id: string; title: string; description: string; acceptance_criteria: string;
  evidence_requirements: string; assignee_id: string | null; due_date: string; estimated_hours: number;
  status: TaskStatus; progress: number; block_reason: string; review_state: ReviewState;
  approval_mode: ApprovalMode; revision: number;
};
export type Evidence = { id: string; label: string; url: string | null; storage_path: string | null; file_name: string | null; created_at: string };
export type TaskReview = { id: string; stage: string; actor_id: string | null; approved: boolean; notes: string; task_revision: number; created_at: string };
export type Message = { id: string; author_id: string | null; body: string; created_at: string };
export type ProjectEvent = { id: string; actor_id: string | null; source: string; event_type: string; payload: Record<string, unknown>; created_at: string };

export const getTaskBoard = cache(async function getTaskBoard(projectId: string) {
  const { client } = await requireUser();
  const { data, error } = await client.from("tasks").select("*").eq("project_id", projectId).order("created_at");
  if (error && ["PGRST205", "42P01"].includes(error.code)) return { tasks: [] as Task[], needsMigration: true };
  if (error) throw new Error("No se pudo consultar el tablero.");
  return { tasks: (data ?? []) as Task[], needsMigration: false };
});

export async function getTaskDetail(projectId: string, taskId: string, includeDelivery = true) {
  const { client } = await requireUser();
  const { data, error } = await client.from("tasks").select("*").eq("project_id", projectId).eq("id", taskId).maybeSingle();
  if (error) throw new Error("No se pudo consultar la tarea.");
  if (!data) return null;
  const [evidence, reviews] = includeDelivery ? await Promise.all([
    client.from("task_evidence").select("id,label,url,storage_path,file_name,created_at").eq("task_id", taskId).order("created_at", { ascending: false }),
    client.from("task_reviews").select("id,stage,actor_id,approved,notes,task_revision,created_at").eq("task_id", taskId).order("created_at", { ascending: false }),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  if (evidence.error || reviews.error) throw new Error("No se pudieron cargar los entregables.");
  return { task: data as Task, evidence: (evidence.data ?? []) as Evidence[], reviews: (reviews.data ?? []) as TaskReview[] };
}

export async function getConversation(projectId: string, taskId: string | null) {
  const { client } = await requireUser();
  let query = client.from("project_messages").select("id,author_id,body,created_at").eq("project_id", projectId);
  query = taskId ? query.eq("task_id", taskId) : query.is("task_id", null);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error("No se pudo cargar la conversación.");
  return ((data ?? []) as Message[]).reverse();
}

export async function getProjectEvents(projectId: string, taskId?: string) {
  const { client } = await requireUser();
  let query = client.from("project_events").select("id,actor_id,source,event_type,payload,created_at").eq("project_id", projectId);
  if (taskId) query = query.contains("payload", { task_id: taskId });
  const { data, error } = await query.order("created_at", { ascending: false }).limit(30);
  if (error) throw new Error("No se pudo cargar el historial.");
  return (data ?? []) as ProjectEvent[];
}

"use client";

import { useActionState, type ReactNode } from "react";
import type { TaskFormState } from "@/modules/tasks/schemas";
import { saveTask, sendMessage } from "./actions";

export function TaskForm({ projectId, taskId = null, children, buttonLabel }: {
  projectId: string; taskId?: string | null; children: ReactNode; buttonLabel: string;
}) {
  const [state, action, pending] = useActionState(saveTask.bind(null, projectId, taskId), {} as TaskFormState);
  return <form action={action} className="form-stack">{children}
    <button disabled={pending}>{pending ? "Guardando…" : buttonLabel}</button>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {state.message && <p className="form-success" role="status">{state.message}</p>}
  </form>;
}

export function MessageForm({ projectId, taskId }: { projectId: string; taskId: string | null }) {
  const [state, action, pending] = useActionState(sendMessage.bind(null, projectId, taskId), {} as TaskFormState);
  return <form action={action} className="form-stack">
    <label>Tu mensaje<textarea name="body" required maxLength={4000} placeholder="Comparte un avance, una decisión o una pregunta." /></label>
    <button disabled={pending}>{pending ? "Enviando…" : "Enviar mensaje"}</button>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {state.message && <p className="form-success" role="status">{state.message}</p>}
  </form>;
}

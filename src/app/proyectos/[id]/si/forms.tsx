"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useSI, resumeSI } from "./actions";
import type { SIKind, SIState, SIDraftTask } from "@/modules/si/schemas";
import type { TeamMember } from "@/modules/team/data";

export function SIRequest({ projectId, taskId = null, kind, label, disabled }: { projectId: string; taskId?: string | null; kind: SIKind; label: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState(useSI.bind(null, projectId, taskId), {} as SIState);
  return <form action={action} className="si-request"><input type="hidden" name="operation" value="request" /><input type="hidden" name="kind" value={kind} /><button disabled={disabled || pending}>{pending ? "Solicitando…" : label}</button>{state.error && <p role="alert" className="form-error">{state.error}</p>}{state.message && <p role="status" className="form-success">{state.message}</p>}</form>;
}

export function SIPoll({ projectId, activeIds }: { projectId: string; activeIds: string[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const key = activeIds.join(",");
  useEffect(() => {
    if (!key) return;
    const ids = key.split(",").slice(0, 3);
    let inFlight = false;
    let cancelled = false;
    const resume = () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      startTransition(async () => {
        try {
          for (const id of ids) {
            if (cancelled) return;
            await resumeSI(projectId, id);
          }
          if (!cancelled) router.refresh();
        } finally { inFlight = false; }
      });
    };
    resume();
    const timer = setInterval(resume, 3000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [key, projectId, router]);
  return null;
}

export function SIRetry({ projectId, runId }: { projectId: string; runId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return <button className="secondary" disabled={pending} onClick={() => startTransition(async () => { await resumeSI(projectId, runId); router.refresh(); })}>{pending ? "Reintentando…" : "Reintentar solicitud"}</button>;
}

export function SIApply({ projectId, runId }: { projectId: string; runId: string }) {
  const [state, action, pending] = useActionState(useSI.bind(null, projectId, null), {} as SIState);
  return <form action={action} className="form-stack"><input type="hidden" name="operation" value="apply" /><input type="hidden" name="runId" value={runId} /><p className="muted">Al aprobar se aplicarán todos los cambios de esta propuesta. Las actividades modificadas deberán revisarse de nuevo.</p><button disabled={pending}>{pending ? "Aplicando…" : "Aprobar y aplicar cambios"}</button>{state.error && <p className="form-error" role="alert">{state.error}</p>}{state.message && <p className="form-success" role="status">{state.message}</p>}</form>;
}

export function SIPlanEditor({ projectId, runId, tasks, members }: { projectId: string; runId: string; tasks: SIDraftTask[]; members: TeamMember[] }) {
  const [draft, setDraft] = useState(tasks);
  const [state, action, pending] = useActionState(useSI.bind(null, projectId, null), {} as SIState);
  function change(index: number, field: keyof SIDraftTask, value: string | number) { setDraft(current => current.map((task, i) => i === index ? { ...task, [field]: value } : task)); }
  return <form action={action} className="form-stack" onInvalidCapture={event => { (event.target as HTMLInputElement).closest("details")?.setAttribute("open", ""); }}><input type="hidden" name="operation" value="apply" /><input type="hidden" name="runId" value={runId} /><input type="hidden" name="tasks" value={JSON.stringify(draft)} />
    {draft.map((task, index) => <details className="si-draft disclosure" key={index}><summary>{task.title}</summary><div className="form-stack">
      <label>Título<input value={task.title} required minLength={3} maxLength={160} onChange={event => change(index, "title", event.target.value)} /></label>
      <label>Descripción<textarea value={task.description} maxLength={5000} onChange={event => change(index, "description", event.target.value)} /></label>
      <div className="field-grid"><label>Responsable<select value={task.assignee_id} onChange={event => change(index, "assignee_id", event.target.value)}>{members.map(member => <option value={member.user_id} key={member.user_id}>{member.name}</option>)}</select></label><label>Fecha<input type="date" value={task.due_date} required onChange={event => change(index, "due_date", event.target.value)} /></label><label>Horas<input type="number" min={0.01} max={10000} step="0.01" value={task.estimated_hours} onChange={event => change(index, "estimated_hours", Number(event.target.value))} /></label></div>
      <label>Criterios de aceptación<textarea required minLength={10} maxLength={5000} value={task.acceptance_criteria} onChange={event => change(index, "acceptance_criteria", event.target.value)} /></label>
      <label>Evidencias requeridas<textarea required minLength={5} maxLength={2000} value={task.evidence_requirements} onChange={event => change(index, "evidence_requirements", event.target.value)} /></label>
      <p className="muted">{task.rationale}</p><button type="button" className="secondary" onClick={() => setDraft(current => current.filter((_, i) => i !== index))}>Quitar del plan</button>
    </div></details>)}
    <p className="muted">Revisa y ajusta las actividades antes de aprobar. Se crearán {draft.length} actividades nuevas.</p><button disabled={pending || !draft.length}>{pending ? "Creando actividades…" : "Aprobar plan y crear actividades"}</button>{state.error && <p className="form-error" role="alert">{state.error}</p>}{state.message && <p className="form-success" role="status">{state.message}</p>}
  </form>;
}

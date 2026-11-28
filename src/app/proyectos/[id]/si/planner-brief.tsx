"use client";

import { useActionState, useState } from "react";
import type { SIState } from "@/modules/si/schemas";
import { useSI } from "./actions";

export function PlannerBrief({ projectId, objective, ready, busy }: { projectId: string; objective: string; ready: boolean; busy: boolean }) {
  const [state, action, pending] = useActionState(useSI.bind(null, projectId, null), {} as SIState);
  const [brief, setBrief] = useState({ outcome: objective.slice(0, 800), requirements: "", constraints: "", questions: "", target_date: "" });
  function change(field: keyof typeof brief, value: string) { setBrief(current => ({ ...current, [field]: value })); }
  return <details className="planner-brief disclosure" open><summary>Trabajar las actividades con la SI</summary>
    <p className="muted">Cuéntale qué necesita construir el equipo. La SI propondrá actividades, requisitos de entrega, responsables y tiempos. Si falta información esencial, te indicará qué aclarar.</p>
    <form action={action} className="form-stack"><input type="hidden" name="operation" value="guided-plan" />
      <label>¿Qué resultado concreto necesitas?<textarea name="outcome" required minLength={10} maxLength={800} value={brief.outcome} onChange={event => change("outcome", event.target.value)} placeholder="Qué producto debe quedar listo y quién lo utilizará." /></label>
      <label>¿Qué debe cumplir obligatoriamente?<textarea name="requirements" required minLength={10} maxLength={1200} value={brief.requirements} onChange={event => change("requirements", event.target.value)} placeholder="Funciones, alcance, calidad esperada y cómo sabremos que funciona." /></label>
      <div className="field-grid"><label>Fecha objetivo, si la conoces<input name="target_date" type="date" value={brief.target_date} onChange={event => change("target_date", event.target.value)} /></label><label>Recursos y restricciones<textarea name="constraints" maxLength={700} value={brief.constraints} onChange={event => change("constraints", event.target.value)} placeholder="Disponibilidad del equipo, herramientas, presupuesto o límites." /></label></div>
      <label>¿Qué dudas quieres resolver con la SI?<textarea name="questions" maxLength={700} value={brief.questions} onChange={event => change("questions", event.target.value)} placeholder="Por ejemplo: no sé cómo dividir el trabajo o qué evidencia pedir." /></label>
      <button disabled={pending || busy}>{pending ? "Guardando y solicitando…" : busy ? "La SI está preparando el plan" : ready ? "Guardar indicaciones y proponer actividades" : "Guardar indicaciones del proyecto"}</button>
      <p className="muted">Las indicaciones quedan en la conversación del proyecto. Las actividades solo se crean cuando revisas y apruebas el plan.</p>
      {state.error && <p className="form-error" role="alert">{state.error}</p>}{state.message && <p className="form-success" role="status">{state.message}</p>}
    </form>
  </details>;
}

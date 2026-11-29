import Link from "next/link";
import { isSIConfigured } from "@/modules/si/config";
import { getSIRuns } from "@/modules/si/data";
import { siKindLabels } from "@/modules/si/schemas";
import { getProjectTeam } from "@/modules/team/data";
import type { ProjectRole } from "@/modules/projects/rules";
import { SIRequest, SIPoll, SIPlanEditor, SIApply, SIRetry } from "./forms";
import { PlannerBrief } from "./planner-brief";

export async function SIPanel({ projectId, taskId = null, role, viewerId, taskState, isTaskOwner = false, objective }: {
  projectId: string; taskId?: string | null; role: ProjectRole; viewerId: string;
  taskState?: { status: string; review_state: string }; isTaskOwner?: boolean;
  objective?: string;
}) {
  const [{ runs, sources, needsMigration }, { members }] = await Promise.all([getSIRuns(projectId, taskId), getProjectTeam(projectId, role)]);
  const ready = isSIConfigured();
  const leader = role === "leader";
  const active = runs.filter(run => run.status === "running" || (run.status === "queued" && run.attempts < 3)).map(run => ({ id: run.id, status: run.status }));
  const statuses = { queued: "En espera", running: "Analizando", completed: "Resultado disponible", failed: "Requiere atención", applied: "Aplicada al proyecto" };
  const changedFieldLabels: Record<string, string> = { title: "Título", description: "Descripción", acceptance_criteria: "Criterios", evidence_requirements: "Evidencias", assignee_id: "Responsable", due_date: "Entrega", estimated_hours: "Horas" };
  function sourceLinks(ids: string[]) {
    return <details className="si-sources"><summary>Ver mensajes de origen</summary><ul>{ids.map(id => {
      const source = sources.find(message => message.id === id);
      if (!source) return null;
      return <li key={id}><Link className="text-link" href={`${source.task_id ? `/proyectos/${projectId}/tareas/${source.task_id}?vista=conversacion` : `/proyectos/${projectId}/conversacion`}#message-${id}`}>{source.body.slice(0, 160)}{source.body.length > 160 ? "…" : ""}</Link></li>;
    })}</ul></details>;
  }
  return <section className="si-panel panel" id={taskId ? "si-actividad" : "plan-con-si"} aria-label={taskId ? "SI de la actividad" : "SI del proyecto"}>
    <div className="section-heading"><div><p className="eyebrow">SUPER INTELIGENCIA</p><h2>{taskId ? "SI de la actividad" : "Tu dirección de operaciones"}</h2></div><span className="badge">{ready ? "Configuración presente" : "Conexión pendiente"}</span></div>
    {needsMigration ? <p className="notice">Aplica <code>202611280004_si.sql</code> en Supabase para activar las solicitudes y propuestas de la SI.</p> : <>
      {!ready && <p className="notice">El líder debe configurar la conexión de la SI en el servidor de Render. Después estará disponible para el equipo desde la dirección publicada.</p>}
      <p className="muted">La SI analiza el contexto de este proyecto. Sus cambios al plan requieren aprobación del líder. Las revisiones de entregas requieren además la aprobación humana.</p>
      {!taskId && leader && objective && <PlannerBrief key={projectId} projectId={projectId} objective={objective} ready={ready} busy={runs.some(run => run.kind === "plan" && ["queued", "running"].includes(run.status))} />}
      <div className="si-actions">
        {!taskId && leader && <div id="asignaciones-si"><SIRequest projectId={projectId} kind="assign" label="Asignar actividades por capacidades" disabled={!ready} /></div>}
        <SIRequest projectId={projectId} taskId={taskId} kind="summary" label="Resumen ejecutivo" disabled={!ready} />
        {!taskId && <SIRequest projectId={projectId} kind="audit" label="Analizar acuerdos y cambios" disabled={!ready} />}
        {taskId && taskState?.status === "blocked" && <SIRequest projectId={projectId} taskId={taskId} kind="unblock" label="Pedir ayuda con el bloqueo" disabled={!ready} />}
        {taskId && taskState?.review_state === "si_pending" && (leader || isTaskOwner) && <SIRequest projectId={projectId} taskId={taskId} kind="review" label="Revisar entrega con SI" disabled={!ready} />}
      </div>
      {!taskId && leader && <details className="disclosure"><summary>Volver a proponer un plan con las indicaciones guardadas</summary><SIRequest projectId={projectId} kind="plan" label="Solicitar otra propuesta de actividades" disabled={!ready} /></details>}
      <p className="muted">Contexto reciente: hasta 30 actividades y 40 mensajes. Cada solicitud puede consumir recursos de la API. Aquí se conservan el plan pendiente de revisión, las propuestas recientes y las últimas solicitudes.</p>
      {ready && <SIPoll projectId={projectId} activeRuns={active} />}
      <div className="si-results">{runs.map(run => <details className="si-result disclosure" id={`si-run-${run.id}`} key={run.id} open={runs[0]?.id === run.id}>
        <summary>{siKindLabels[run.kind]} · {statuses[run.status]}</summary>
        <p className="muted">{new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" }).format(new Date(run.created_at))}</p>
        {["queued", "running"].includes(run.status) && <p role="status">La solicitud está guardada. Puedes seguir trabajando mientras la SI prepara el resultado.</p>}
        {run.error_message && <p className="form-error">{run.error_message}</p>}
        {run.status === "failed" && run.attempts < 3 && ready && (leader || run.requested_by === viewerId) && <SIRetry projectId={projectId} runId={run.id} />}
        {run.result && <div className="form-stack"><p className="preserve">{run.result.summary}</p>
          {run.result.decisions.length > 0 && <div><h3>Decisiones registradas</h3><ul>{run.result.decisions.map((decision, index) => <li key={index}><p>{decision.text}</p>{sourceLinks(decision.source_message_ids)}</li>)}</ul></div>}
          {run.result.recommendations.length > 0 && <div><h3>Recomendaciones</h3><ul>{run.result.recommendations.map((recommendation, index) => <li key={index}>{recommendation}</li>)}</ul></div>}
          {run.result.review && <div><h3>{run.result.review.approved ? "Preaprobación de la SI" : "Cambios solicitados por la SI"}</h3><p className="preserve">{run.result.review.notes}</p><ul>{run.result.review.checks.map((check, index) => <li key={index}><strong>{check.outcome === "met" ? "Verificado" : check.outcome === "missing" ? "Falta evidencia" : "Sin confirmar"}:</strong> {check.requirement}</li>)}</ul></div>}
          {run.result.tasks.length > 0 && (leader && run.status === "completed" ? <SIPlanEditor projectId={projectId} runId={run.id} tasks={run.result.tasks} members={members} /> : <ul>{run.result.tasks.map((task, index) => <li key={index}>{task.title} · {task.estimated_hours} h</li>)}</ul>)}
          {run.result.proposals.length > 0 && <div><h3>Cambios propuestos</h3>{run.result.proposals.map((proposal, index) => <article className="si-draft" key={index}><Link className="text-link" href={`/proyectos/${projectId}/tareas/${proposal.task_id}`}>Ver actividad</Link><p>{proposal.reason}</p><dl>{Object.entries(proposal.changes).filter(([, value]) => value !== null).map(([field, value]) => <div key={field}><dt>{changedFieldLabels[field]}</dt><dd>{field === "assignee_id" ? members.find(member => member.user_id === value)?.name ?? "Integrante" : String(value)}</dd></div>)}</dl>{proposal.source_message_ids.length > 0 && sourceLinks(proposal.source_message_ids)}</article>)}{leader && run.status === "completed" && <SIApply projectId={projectId} runId={run.id} />}</div>}
          {run.status === "applied" && <p className="form-success">El líder aprobó esta propuesta y los cambios quedaron registrados.</p>}
        </div>}
      </details>)}</div>
    </>}
  </section>;
}

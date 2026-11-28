import Link from "next/link";
import { getTaskBoard, getConversation, getProjectEvents } from "@/modules/tasks/data";
import { statusLabels, reviewLabels, type TaskStatus } from "@/modules/tasks/schemas";
import { getProjectTeam, type TeamMember } from "@/modules/team/data";
import type { ProjectRole } from "@/modules/projects/rules";
import { TaskFields } from "./fields";
import { TaskForm, MessageForm } from "./forms";
import { LiveProject } from "../live";

export function formatDate(value: string, withTime = false) {
  return new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", ...(withTime ? { timeStyle: "short" as const } : {}), timeZone: "America/Mexico_City" }).format(new Date(withTime ? value : `${value}T12:00:00Z`));
}

export async function ExecutionPanel({ projectId, role }: { projectId: string; role: ProjectRole }) {
  const [{ tasks, needsMigration }, { members }] = await Promise.all([getTaskBoard(projectId), getProjectTeam(projectId, role)]);
  if (needsMigration) return <div className="notice"><strong>Activa el tablero y las entregas</strong><p>Aplica la migración <code>202611280003_execution.sql</code> en Supabase. Después podrás crear tareas, adjuntar evidencias y conversar con el equipo.</p></div>;
  const done = tasks.filter(task => task.status === "done").length;
  return <section className="execution-section" id="tablero" aria-labelledby="board-title">
    <div className="section-heading"><div><p className="eyebrow">DEL PLAN A LA ENTREGA</p><h2 id="board-title">Tablero del proyecto</h2><p className="muted">{done} de {tasks.length} actividades terminadas</p></div><LiveProject projectId={projectId} /></div>
    {role === "leader" && <details className="panel disclosure"><summary>Crear una actividad</summary><TaskForm projectId={projectId} buttonLabel="Crear actividad"><input type="hidden" name="operation" value="create" /><TaskFields members={members} /></TaskForm></details>}
    <div className="board">{(Object.keys(statusLabels) as TaskStatus[]).map((status, index) => {
      const column = tasks.filter(task => task.status === status);
      return <section className={`column column-${index}`} key={status}><div className="section-heading"><h3>{statusLabels[status]}</h3><span className="count">{column.length}</span></div>
        {column.length === 0 && <p>Sin actividades en este estado.</p>}
        {column.map(task => <Link className="task-card" href={`/proyectos/${projectId}/tareas/${task.id}`} key={task.id}>
          <h3>{task.title}</h3><p>{members.find(member => member.user_id === task.assignee_id)?.name ?? (task.assignee_id ? "Perfil pendiente" : "Sin responsable")}</p>
          <progress value={task.progress} max={100} aria-label={`Avance de ${task.title}`} /><div className="section-heading"><span>{task.progress}%</span><span>{task.estimated_hours} h</span></div>
          <p>Entrega: {formatDate(task.due_date)}</p>
          {task.review_state !== "working" && <span className="review-tag">{reviewLabels[task.review_state]}</span>}
          {task.status === "blocked" && <p className="block-note">{task.block_reason}</p>}
        </Link>)}
      </section>;
    })}</div>
    <div className="workspace-grid"><Conversation projectId={projectId} taskId={null} members={members} /><History projectId={projectId} members={members} /></div>
  </section>;
}

export async function Conversation({ projectId, taskId, members }: { projectId: string; taskId: string | null; members: TeamMember[] }) {
  const messages = await getConversation(projectId, taskId);
  return <section className="panel"><h2>{taskId ? "Conversación de la actividad" : "Conversación del proyecto"}</h2>
    <p className="muted">Los mensajes quedan guardados y, con la SI configurada, generan un análisis de acuerdos. Los cambios al plan siempre requieren aprobación del líder.</p>
    <ol className="message-list">{messages.length === 0 && <li className="muted">Comparte el primer avance con tu equipo.</li>}{messages.map(message => <li id={`message-${message.id}`} key={message.id}>
      <div className="section-heading"><strong>{members.find(member => member.user_id === message.author_id)?.name ?? (message.author_id ? "Integrante" : "Cuenta eliminada")}</strong><time className="muted" dateTime={message.created_at}>{formatDate(message.created_at, true)}</time></div><p className="preserve">{message.body}</p>
    </li>)}</ol><MessageForm projectId={projectId} taskId={taskId} />
  </section>;
}

const eventLabels: Record<string, string> = {
  "project.created": "Proyecto creado", "invitation.created": "Invitación creada", "invitation.revoked": "Invitación revocada", "member.joined": "Integrante incorporado",
  "member.role_changed": "Rol actualizado", "project.approval_changed": "Aprobación final actualizada", "task.created": "Actividad creada", "task.updated": "Definición de actividad actualizada",
  "task.progress_updated": "Avance actualizado", "task.blocked": "Bloqueo reportado", "task.evidence_added": "Evidencia adjuntada", "task.submitted": "Entrega enviada a revisión",
  "task.review_approved": "Revisión aprobada", "task.changes_requested": "Cambios solicitados", "task.reopened": "Actividad reabierta", "task.si_approved": "Revisión de la SI aprobada", "task.si_rejected": "Observaciones de la SI registradas", "message.sent": "Mensaje registrado",
  "si.requested": "Análisis de la SI solicitado", "si.completed": "Resultado de la SI disponible", "si.failed": "Análisis de la SI pendiente de atención", "si.proposal_applied": "Propuesta de la SI aprobada por el líder",
};

export async function History({ projectId, taskId, members }: { projectId: string; taskId?: string; members: TeamMember[] }) {
  const events = await getProjectEvents(projectId, taskId);
  return <section className="panel"><h2>Historial de actualizaciones</h2><p className="muted">Últimos 30 eventos registrados.</p><ol className="history-list">{events.map(event => <li key={event.id}>
    <strong>{eventLabels[event.event_type] ?? "Actualización del proyecto"}</strong><p className="muted">{event.source === "si" ? "SI" : members.find(member => member.user_id === event.actor_id)?.name ?? (event.actor_id ? "Integrante" : "Cuenta eliminada")} · {formatDate(event.created_at, true)}</p>
    {typeof event.payload.reason === "string" && <p className="preserve">{event.payload.reason}</p>}
    {typeof event.payload.task_id === "string" && !taskId && <Link className="text-link" href={`/proyectos/${projectId}/tareas/${event.payload.task_id}`}>Ver actividad</Link>}
  </li>)}</ol></section>;
}

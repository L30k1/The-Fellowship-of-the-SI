import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { getTaskDetail } from "@/modules/tasks/data";
import { getProjectTeam } from "@/modules/team/data";
import { reviewLabels, statusLabels } from "@/modules/tasks/schemas";
import { TaskForm } from "../forms";
import { TaskFields } from "../fields";
import { Conversation, History, formatDate } from "../panels";
import { SIPanel } from "../../si/panel";

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string; taskId: string }>; searchParams: Promise<{ vista?: string }> }) {
  const { id, taskId } = await params;
  const sections = [ ["entrega", "Entrega"], ["seguimiento", "Seguimiento"], ["si", "SI de la actividad"], ["conversacion", "Conversación"], ["historial", "Historial"] ];
  const requestedView = (await searchParams).vista;
  const view = sections.some(([key]) => key === requestedView) ? requestedView : "entrega";
  const taskPath = `/proyectos/${id}/tareas/${taskId}`;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(taskId).success) notFound();
  const { client, user } = await requireUser();
  const [{ data: membership }, detail] = await Promise.all([
    client.from("project_members").select("role").eq("project_id", id).eq("user_id", user.id).maybeSingle(),
    getTaskDetail(id, taskId, view === "entrega"),
  ]);
  if (!membership || !detail) notFound();
  const { task, evidence, reviews } = detail;
  const { members } = await getProjectTeam(id, membership.role);
  const isLeader = membership.role === "leader";
  const canWork = (isLeader || task.assignee_id === user.id) && task.status !== "done" && ["working", "changes_requested"].includes(task.review_state);
  const canReview = (isLeader && task.review_state === "leader_pending") || (membership.role === "supervisor" && task.review_state === "supervisor_pending");
  const revision = <input type="hidden" name="revision" value={task.revision} />;
  const stages: Record<string, string> = { si: "SI", leader: "Líder", supervisor: "Supervisor" };

  return <section className="workspace">
    <Link className="text-link" href={`/proyectos/${id}/tareas`}>← Volver a actividades</Link>
    <div className="project-heading"><div><p className="eyebrow">ACTIVIDAD DEL EQUIPO</p><h1>{task.title}</h1><span className="badge">{statusLabels[task.status]}</span> <span className="review-tag">{reviewLabels[task.review_state]}</span></div></div>
    <div className="task-metrics"><div><span>Responsable</span><strong>{members.find(member => member.user_id === task.assignee_id)?.name ?? (task.assignee_id ? "Perfil pendiente" : "Sin responsable")}</strong></div><div><span>Fecha de entrega</span><strong>{formatDate(task.due_date)}</strong></div><div><span>Tiempo estimado</span><strong>{task.estimated_hours} horas</strong></div><div><span>Avance reportado</span><strong>{task.progress}%</strong></div></div>
    {task.status === "blocked" && <div className="notice blocked"><strong>Bloqueo reportado</strong><p className="preserve">{task.block_reason}</p><p>Usa la conversación de la actividad para coordinar la solución con el equipo.</p></div>}
    {task.review_state === "si_pending" && <div className="notice"><strong>Entrega guardada · Revisión de la SI pendiente</strong><p>Consulta la solicitud en <Link className="text-link" href={`${taskPath}?vista=si`}>SI de la actividad</Link>. Si todavía no se ha iniciado, puedes pedir la revisión desde ahí.</p></div>}
    <nav className="task-section-nav" aria-label="Secciones de la actividad">{sections.map(([key, label]) => <Link key={key} href={`${taskPath}?vista=${key}`} aria-current={view === key ? "page" : undefined}>{label}</Link>)}</nav>
    {view === "entrega" && (canWork || canReview) && <p><Link className="button" href={`${taskPath}?vista=seguimiento`}>{canReview ? "Revisar esta entrega" : "Registrar avance o enviar a revisión"}</Link></p>}
    {view === "seguimiento" && !canWork && !canReview && <p className="notice">Esta actividad no tiene acciones de avance o revisión disponibles para tu rol en su estado actual.</p>}
    <div className="task-layout"><div className="task-main">
      {view === "entrega" && <><article className="panel"><h2>Lo que vamos a entregar</h2><p className="preserve">{task.description || "Sin descripción adicional."}</p><h3>Criterios de aceptación</h3><p className="preserve">{task.acceptance_criteria}</p><h3>Evidencias requeridas</h3><p className="preserve">{task.evidence_requirements}</p></article>
      <section className="panel"><h2>Evidencias de la entrega</h2><ul className="evidence-list">{evidence.length === 0 && <li className="muted">Todavía no se han adjuntado evidencias.</li>}{evidence.map(item => <li key={item.id}><strong>{item.label}</strong><p className="muted">{formatDate(item.created_at, true)}</p>{item.url ? <a className="text-link wrap" href={item.url} target="_blank" rel="noopener noreferrer">Abrir enlace de evidencia</a> : <a className="text-link" href={`/api/evidencias/${item.id}`}>Descargar {item.file_name ?? "archivo"}</a>}</li>)}</ul>
        {canWork && <details className="disclosure"><summary>Adjuntar una evidencia</summary><TaskForm projectId={id} taskId={taskId} buttonLabel="Guardar evidencia">
          <input type="hidden" name="operation" value="evidence" />{revision}
          <label>Descripción de la evidencia<input name="label" required minLength={3} maxLength={160} placeholder="Qué muestra y a qué requisito responde" /></label>
          <label>Enlace a documento, repositorio o commit<input name="url" type="url" maxLength={2048} placeholder="https://…" /></label>
          <label>O sube un archivo<input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,text/plain" /><span className="muted">JPG, PNG, WebP, PDF o TXT, hasta 10 MB. Si eliges un archivo se usará en lugar del enlace.</span></label>
        </TaskForm></details>}
      </section>
      <section className="panel"><h2>Revisiones de la entrega</h2><p className="muted">Las revisiones quedan vinculadas a la versión enviada. Una nueva entrega requiere una nueva revisión.</p><ol className="history-list">{reviews.length === 0 && <li className="muted">Sin revisiones registradas.</li>}{reviews.map(review => <li key={review.id}><strong>{stages[review.stage]} · {review.approved ? "Aprobada" : "Cambios solicitados"}</strong><p className="muted">Versión {review.task_revision} · {formatDate(review.created_at, true)}</p><p className="preserve">{review.notes || "Sin observaciones adicionales."}</p></li>)}</ol></section>
      </>}
      {view === "conversacion" && <Conversation projectId={id} taskId={taskId} members={members} />}
    </div><aside className="task-side">
      {view === "si" && <SIPanel projectId={id} taskId={taskId} role={membership.role} viewerId={user.id} taskState={task} isTaskOwner={task.assignee_id === user.id} />}
      {view === "seguimiento" && canWork && <section className="panel"><h2>Reportar avance</h2><TaskForm projectId={id} taskId={taskId} buttonLabel="Guardar avance"><input type="hidden" name="operation" value="progress" />{revision}
        <label>Estado<select name="status" defaultValue={task.status}><option value="pending">Pendientes</option><option value="in_progress">En desarrollo</option><option value="blocked">Atorados</option></select></label>
        <label>Porcentaje de avance<input name="progress" type="number" min={0} max={99} required defaultValue={Math.min(task.progress, 99)} /></label>
        <label>Motivo del bloqueo<textarea name="block_reason" maxLength={2000} defaultValue={task.block_reason} placeholder="Obligatorio si seleccionas Atorados." /></label>
      </TaskForm><div className="submit-delivery"><h3>Enviar la entrega</h3><p className="muted">Comprueba los requisitos y adjunta las evidencias antes de enviar.</p><TaskForm projectId={id} taskId={taskId} buttonLabel="Enviar a revisión"><input type="hidden" name="operation" value="submit" />{revision}</TaskForm></div></section>}
      {view === "seguimiento" && canReview && <section className="panel"><h2>Revisar entrega</h2><p className="muted">Tu revisión corresponde al rol de {isLeader ? "líder" : "supervisor"}.</p><TaskForm projectId={id} taskId={taskId} buttonLabel="Registrar revisión"><input type="hidden" name="operation" value="review" />{revision}
        <label>Resultado<select name="approved"><option value="true">Aprobar entrega</option><option value="false">Solicitar cambios</option></select></label>
        <label>Observaciones<textarea name="notes" maxLength={10000} placeholder="Si solicitas cambios, explica qué debe corregirse." /></label>
      </TaskForm></section>}
      {view === "seguimiento" && isLeader && task.status !== "done" && <details className="panel disclosure"><summary>Editar definición de la actividad</summary><TaskForm projectId={id} taskId={taskId} buttonLabel="Guardar definición"><input type="hidden" name="operation" value="edit" />{revision}<TaskFields members={members} task={task} /><p className="muted">Cambiar los requisitos o la asignación invalida la revisión en curso.</p></TaskForm></details>}
      {view === "seguimiento" && isLeader && (task.status === "done" || !["working", "changes_requested"].includes(task.review_state)) && <details className="panel disclosure"><summary>Reabrir la actividad</summary><TaskForm projectId={id} taskId={taskId} buttonLabel="Reabrir actividad"><input type="hidden" name="operation" value="reopen" />{revision}<label>Motivo<textarea name="reason" required minLength={10} maxLength={2000} /></label><p className="muted">Se conserva el historial y se requerirán nuevas revisiones para terminarla.</p></TaskForm></details>}
      {view === "historial" && <History projectId={id} taskId={taskId} members={members} />}
    </aside></div>
  </section>;
}

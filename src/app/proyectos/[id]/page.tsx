import Link from "next/link";
import { getProjectWorkspace } from "@/modules/projects/data";
import { getTaskBoard } from "@/modules/tasks/data";
import { ProjectGuide } from "./guide";

export default async function Project({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ project, role, user }, { tasks }] = await Promise.all([getProjectWorkspace(id), getTaskBoard(id)]);
  const done = tasks.filter(task => task.status === "done").length;
  const blocked = tasks.filter(task => task.status === "blocked").length;
  const review = tasks.filter(task => ["si_pending", "leader_pending", "supervisor_pending"].includes(task.review_state)).length;
  const base = `/proyectos/${id}`;
  return <section aria-labelledby="overview-title">
    <div className="page-intro"><p className="eyebrow">VISTA GENERAL</p><h1 id="overview-title">Resumen del proyecto</h1><p className="muted">Lo esencial para saber cómo va el equipo y qué sigue.</p></div>
    <div className="project-stats">
      <Link href={`${base}/tareas`}><span>Actividades</span><strong>{tasks.length}</strong><small>{done} terminadas</small></Link>
      <Link href={`${base}/tareas`}><span>En revisión</span><strong>{review}</strong><small>Entregas pendientes</small></Link>
      <Link href={`${base}/tareas`}><span>Bloqueadas</span><strong>{blocked}</strong><small>Necesitan atención</small></Link>
    </div>
    <ProjectGuide projectId={id} viewerId={user.id} role={role} />
    <article className="panel project-objective"><h2>El objetivo compartido</h2>{project.objective.length > 400 ? <><p>{project.objective.slice(0, 400)}…</p><details><summary>Leer el objetivo completo</summary><p className="preserve">{project.objective}</p></details></> : <p className="preserve">{project.objective}</p>}</article>
    <div className="project-shortcuts" aria-label="Accesos rápidos">
      <Link className="panel" href={`${base}/tareas`}><h2>Continuar el trabajo <span aria-hidden="true">↗</span></h2><p>Consulta responsables, avances y entregas.</p></Link>
      <Link className="panel" href={`${base}/si`}><h2>Planificar con SI <span aria-hidden="true">↗</span></h2><p>Prepara y revisa propuestas para tu proyecto.</p></Link>
    </div>
  </section>;
}

import Link from "next/link";
import { getProjectTeam } from "@/modules/team/data";
import { getTaskBoard } from "@/modules/tasks/data";
import { leaderNextStep } from "@/modules/projects/guidance";
import type { ProjectRole } from "@/modules/projects/rules";
import { getSIRuns } from "@/modules/si/data";

export async function ProjectGuide({ projectId, viewerId, role }: { projectId: string; viewerId: string; role: ProjectRole }) {
  const [{ members, invitations }, { tasks }, { runs }] = await Promise.all([getProjectTeam(projectId, role), getTaskBoard(projectId), getSIRuns(projectId, null)]);
  const leader = role === "leader";
  const plan = runs.find(run => run.kind === "plan" && ["queued", "running", "completed"].includes(run.status));
  const next = leaderNextStep({ projectId, leaderId: viewerId, memberCount: members.length, pendingInvites: invitations.length, tasks, plan: plan ? { id: plan.id, status: plan.status, taskCount: plan.result?.tasks.length ?? 0 } : undefined });
  const missingSkills = members.filter(member => !member.skills.length).length;
  return <section className="project-guide" id="guia-del-proyecto" aria-label={leader ? "Guía del líder" : "Tu participación en el proyecto"}>
    <div className="guide-main"><p className="eyebrow">{leader ? "GUÍA DEL LÍDER" : "TRABAJO COMPARTIDO"}</p><h2>{leader ? next.title : "Tu equipo y tus actividades en un mismo espacio"}</h2>
      <p>{leader ? next.body : "Consulta tus actividades, registra avances y conversa con el equipo. Completa tus capacidades para que la SI pueda proponer responsabilidades acordes con tu experiencia."}</p>
      <div className="actions"><Link className="button" href={leader ? next.href : `/proyectos/${projectId}/tareas`}>{leader ? next.label : "Ver actividades"}</Link><Link className="button secondary" href={`/proyectos/${projectId}/equipo`}>{leader ? "Añadir personas" : "Ver personas del proyecto"}</Link></div>
      {missingSkills > 0 && <p className="guide-hint">{missingSkills === 1 ? "Una persona aún no registra sus habilidades." : `${missingSkills} personas aún no registran sus habilidades.`} Cada integrante las completa en <Link className="text-link" href="/perfil">Mi perfil</Link>; la SI las necesita para fundamentar sus propuestas.</p>}
    </div>
    <aside className="guide-team"><p className="eyebrow">PERSONAS DEL PROYECTO</p><strong className="guide-count">{members.length}</strong><p>{members.length === 1 ? "persona incorporada" : "personas incorporadas"}</p><ul className="team-preview">{members.slice(0, 5).map(member => <li key={member.user_id}>{member.name}<span>{member.role === "leader" ? "Líder" : member.role === "supervisor" ? "Supervisor" : "Integrante"}</span></li>)}</ul>
      {invitations.length > 0 && <p className="muted">{invitations.length} {invitations.length === 1 ? "invitación pendiente de aceptación" : "invitaciones pendientes de aceptación"}</p>}
      <Link className="text-link" href={`/proyectos/${projectId}/equipo`}>{leader ? "Gestionar personas y roles" : "Consultar el equipo"}</Link>
    </aside>
  </section>;
}

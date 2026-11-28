import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/session";
import { z } from "zod";
import type { ProjectRole } from "@/modules/projects/rules";
import { ExecutionPanel } from "./tareas/panels";
import { SIPanel } from "./si/panel";
import { ProjectGuide } from "./guide";

export default async function Project({ params }: { params: Promise<{ id: string }> }) {
  const { client, user } = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { data: project, error } = await client.from("projects").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error("No se pudo consultar el proyecto.");
  if (!project) notFound();
  const { data: membership, error: membershipError } = await client.from("project_members").select("role").eq("project_id", id).eq("user_id", user.id).single();
  if (membershipError) throw new Error("No se pudo consultar la membresía.");
  const roles: Record<string, string> = { leader: "Líder", supervisor: "Supervisor", member: "Integrante" };
  return <section className="workspace">
    <Link className="text-link" href="/proyectos">Todos mis proyectos</Link>
    <div className="project-heading"><div>
      <p className="eyebrow">{project.context === "academic" ? "PROYECTO ACADÉMICO" : "PROYECTO EMPRESARIAL"}</p>
      <h1>{project.name}</h1>
    </div><span className="badge">{roles[membership.role]}</span></div>
    <nav className="project-nav" aria-label="Secciones del proyecto"><a href="#guia-del-proyecto">Siguiente paso</a><a href="#plan-con-si">Actividades con SI</a><Link href={`/proyectos/${id}/equipo`}>{membership.role === "leader" ? "Añadir personas" : "Personas"}</Link><a href="#tablero">Tablero</a></nav>
    <ProjectGuide projectId={id} viewerId={user.id} role={membership.role as ProjectRole} />
    <article className="panel"><h2>El objetivo compartido</h2><p className="preserve">{project.objective}</p></article>
    <SIPanel projectId={id} role={membership.role as ProjectRole} viewerId={user.id} objective={project.objective} />
    <ExecutionPanel projectId={id} role={membership.role as ProjectRole} />
  </section>;
}

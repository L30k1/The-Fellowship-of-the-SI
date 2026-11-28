import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import type { ProjectRole, ApprovalMode } from "@/modules/projects/rules";
import { TeamPanel } from "./panel";
import { LiveProject } from "../live";

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { client, user } = await requireUser();
  const [{ data: project, error }, { data: membership }] = await Promise.all([
    client.from("projects").select("name,final_approval").eq("id", id).maybeSingle(),
    client.from("project_members").select("role").eq("project_id", id).eq("user_id", user.id).maybeSingle(),
  ]);
  if (error) throw new Error("No se pudo cargar el equipo.");
  if (!project || !membership) notFound();
  return <section className="workspace"><Link className="text-link" href={`/proyectos/${id}`}>Volver al proyecto</Link><div className="project-heading"><div><p className="eyebrow">{project.name}</p><h1>Personas del proyecto</h1><p className="muted">Incorpora al equipo, define sus responsabilidades y prepara una asignación con SI basada en capacidades.</p></div><div className="form-stack">{membership.role === "leader" && <a className="button" href="#invitar-personas">Añadir personas</a>}<LiveProject projectId={id} /></div></div>
    <div className="notice"><strong>Cada persona conserva su propio perfil</strong><p>Después de aceptar, cada integrante debe completar formación, habilidades y roles en <Link className="text-link" href="/perfil">Mi perfil</Link>. La SI usará esos datos para proponer actividades y responsables.</p></div>
    <TeamPanel projectId={id} viewerId={user.id} role={membership.role as ProjectRole} approvalMode={project.final_approval as ApprovalMode} />
    <p><Link className="button secondary" href={`/proyectos/${id}#asignaciones-si`}>Volver al plan y las asignaciones con SI</Link></p>
  </section>;
}

import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/session";
import { z } from "zod";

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
  return <section className="workspace"><Link className="text-link" href="/proyectos">Todos mis proyectos</Link><div className="project-heading"><div><p className="eyebrow">{project.context === "academic" ? "PROYECTO ACADÉMICO" : "PROYECTO EMPRESARIAL"}</p><h1>{project.name}</h1></div><span className="badge">{roles[membership.role]}</span></div><article className="panel"><h2>El objetivo compartido</h2><p className="preserve">{project.objective}</p></article><div className="notice"><strong>Proyecto creado · Preparación del equipo</strong><p>La base está lista. La siguiente etapa incorporará invitaciones, planificación con SI y tareas. El tablero muestra su estructura inicial; todavía no permite crear o mover actividades.</p></div><div className="board">{["Pendientes", "En desarrollo", "Atorados", "Terminado"].map((label, index) => <section className={`column column-${index}`} key={label}><div className="section-heading"><h2>{label}</h2><span className="count">0</span></div><p>No hay actividades todavía.</p></section>)}</div></section>;
}

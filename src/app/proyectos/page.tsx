import Link from "next/link";
import { requireUser } from "@/lib/session";

export default async function Projects({ searchParams }: { searchParams: Promise<{ mensaje?: string }> }) {
  const { client } = await requireUser();
  const { data: projects, error } = await client.from("projects").select("id,name,objective,context").order("created_at", { ascending: false });
  const { mensaje } = await searchParams;
  return <section className="workspace projects-home"><div className="projects-heading"><div><p className="eyebrow">ESPACIO DE TRABAJO</p><h1>Mis proyectos</h1><p className="muted">Elige un proyecto para continuar donde te quedaste.</p></div><Link className="button" href="/proyectos/nuevo">+ Nuevo proyecto</Link></div>
    {mensaje && <p role="status" className="notice">{mensaje}</p>}
    {error ? <p className="notice" role="alert">No se pudieron cargar los proyectos. Intenta actualizar la página.</p> : projects?.length ? <div className="projects-catalog">{projects.map(project => <Link className="panel project-card" key={project.id} href={`/proyectos/${project.id}`}><span className="badge">{project.context === "academic" ? "Académico" : "Empresarial"}</span><h2>{project.name}</h2><p className="project-excerpt">{project.objective}</p><span className="text-link">Abrir proyecto →</span></Link>)}</div> : <div className="panel empty"><h2>Tu próximo proyecto comienza aquí.</h2><p>Define qué quieres lograr y crea el espacio donde tu equipo lo construirá.</p><Link className="button" href="/proyectos/nuevo">Crear mi primer proyecto</Link></div>}
  </section>;
}

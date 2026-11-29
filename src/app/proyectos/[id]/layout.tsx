import Link from "next/link";
import { getProjectWorkspace } from "@/modules/projects/data";
import { ProjectNavigation } from "./navigation";
import { LiveProject } from "./live";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { project, role } = await getProjectWorkspace(id);
  const roles = { leader: "Líder", supervisor: "Supervisor", member: "Integrante" };
  return <div className="workspace project-workspace">
    <Link className="text-link" href="/proyectos">← Todos mis proyectos</Link>
    <header className="project-banner"><div><p className="eyebrow">{project.context === "academic" ? "PROYECTO ACADÉMICO" : "PROYECTO EMPRESARIAL"}</p><p className="project-name">{project.name}</p></div><span className="badge">{roles[role]}</span></header>
    <div className="project-shell"><aside className="project-sidebar"><ProjectNavigation projectId={id} /><div className="project-live"><LiveProject projectId={id} /></div></aside>
      <div className="project-content" id="contenido-del-proyecto">{children}</div>
    </div>
  </div>;
}

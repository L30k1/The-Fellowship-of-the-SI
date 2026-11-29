import { getProjectWorkspace } from "@/modules/projects/data";
import { SIPanel } from "./panel";

export default async function PlanningPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { project, role, user } = await getProjectWorkspace(id);
  return <section><div className="page-intro"><p className="eyebrow">SUPER INTELIGENCIA</p><h1>Plan con SI</h1><p className="muted">Define el trabajo, consulta análisis y revisa las propuestas antes de aplicarlas.</p></div><SIPanel projectId={id} role={role} viewerId={user.id} objective={project.objective} /></section>;
}

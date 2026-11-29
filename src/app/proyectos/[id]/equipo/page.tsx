import Link from "next/link";
import { getProjectWorkspace } from "@/modules/projects/data";
import { TeamPanel } from "./panel";

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { role, user, approvalMode } = await getProjectWorkspace(id);
  return <section><div className="page-intro"><p className="eyebrow">PERSONAS Y RESPONSABILIDADES</p><h1>Equipo</h1><p className="muted">Consulta los perfiles, administra roles e invita a quienes construirán el proyecto.</p>{role === "leader" && <a className="button" href="#invitar-personas">Añadir personas</a>}</div>
    <TeamPanel projectId={id} viewerId={user.id} role={role} approvalMode={approvalMode} />
    <p><Link className="text-link" href={`/proyectos/${id}/si#asignaciones-si`}>Preparar asignaciones con SI →</Link></p>
  </section>;
}

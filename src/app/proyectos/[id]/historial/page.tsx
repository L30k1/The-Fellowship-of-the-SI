import { getProjectWorkspace } from "@/modules/projects/data";
import { getProjectTeam } from "@/modules/team/data";
import { History } from "../tareas/panels";

export default async function HistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { role } = await getProjectWorkspace(id);
  const { members } = await getProjectTeam(id, role);
  return <section><div className="page-intro"><p className="eyebrow">SEGUIMIENTO DEL PROYECTO</p><h1>Historial</h1><p className="muted">Consulta quién hizo cada cambio y cuándo se registró.</p></div><History projectId={id} members={members} /></section>;
}

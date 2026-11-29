import { getProjectWorkspace } from "@/modules/projects/data";
import { getProjectTeam } from "@/modules/team/data";
import { Conversation } from "../tareas/panels";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { role } = await getProjectWorkspace(id);
  const { members } = await getProjectTeam(id, role);
  return <section><div className="page-intro"><p className="eyebrow">COMUNICACIÓN DEL EQUIPO</p><h1>Conversación</h1><p className="muted">Comparte avances, resuelve dudas y deja los acuerdos en un solo lugar.</p></div><Conversation projectId={id} taskId={null} members={members} /></section>;
}

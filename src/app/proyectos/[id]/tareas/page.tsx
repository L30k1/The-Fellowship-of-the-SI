import { getProjectWorkspace } from "@/modules/projects/data";
import { ExecutionPanel } from "./panels";

export default async function ActivitiesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { role } = await getProjectWorkspace(id);
  return <section><div className="page-intro"><p className="eyebrow">TRABAJO DEL EQUIPO</p><h1>Actividades</h1><p className="muted">Abre una actividad para registrar avances, adjuntar evidencias o revisar una entrega.</p></div><ExecutionPanel projectId={id} role={role} /></section>;
}

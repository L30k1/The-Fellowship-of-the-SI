import type { TeamMember } from "@/modules/team/data";
import type { Task } from "@/modules/tasks/data";

export function TaskFields({ members, task }: { members: TeamMember[]; task?: Task }) {
  return <>
    <label>Título<input name="title" required minLength={3} maxLength={160} defaultValue={task?.title} /></label>
    <label>Descripción<textarea name="description" maxLength={5000} defaultValue={task?.description} /></label>
    <div className="field-grid">
      <label>Responsable<select name="assignee_id" required defaultValue={task?.assignee_id ?? ""}><option value="" disabled>Selecciona un responsable</option>{members.map(member => <option value={member.user_id} key={member.user_id}>{member.name}</option>)}</select></label>
      <label>Fecha de entrega<input type="date" name="due_date" required defaultValue={task?.due_date} /></label>
      <label>Horas estimadas<input type="number" name="estimated_hours" required min={0.01} max={10000} step="0.01" defaultValue={task?.estimated_hours ?? 8} /></label>
    </div>
    <label>Criterios de aceptación<textarea name="acceptance_criteria" required minLength={10} maxLength={5000} defaultValue={task?.acceptance_criteria} placeholder="Describe qué debe cumplir el resultado para aprobarse." /></label>
    <label>Evidencias requeridas<textarea name="evidence_requirements" required minLength={5} maxLength={2000} defaultValue={task?.evidence_requirements} placeholder="Por ejemplo: fotografía del avance, PDF o enlace al commit." /></label>
  </>;
}

import { getProjectTeam } from "@/modules/team/data";
import type { ProjectRole, ApprovalMode } from "@/modules/projects/rules";
import { TeamForm } from "./forms";
import { BulkInvite } from "./bulk-invite";

const labels = { leader: "Líder", supervisor: "Supervisor", member: "Integrante" };

export async function TeamPanel({ projectId, viewerId, role, approvalMode }: {
  projectId: string; viewerId: string; role: ProjectRole; approvalMode: ApprovalMode;
}) {
  const { members, invitations, needsMigration } = await getProjectTeam(projectId, role);
  const isLeader = role === "leader";
  const hasSupervisor = members.some(member => member.role === "supervisor");
  return <section className="team-section" aria-labelledby="team-title" id="personas">
    <div className="section-heading"><div><p className="eyebrow">PERSONAS Y RESPONSABILIDADES</p><h2 id="team-title">El equipo del proyecto</h2></div><span className="badge">{members.length} {members.length === 1 ? "persona" : "personas"}</span></div>
    {needsMigration && <div className="notice" role="status"><strong>Activa la gestión del equipo</strong><p>Aplica la migración <code>202611280002_project_team.sql</code> en el SQL Editor de Supabase. Conserva las tablas y datos que ya tienes.</p></div>}
    <div className="team-grid">
      <div className="panel">
        <h3>Integrantes</h3>
        <ul className="member-list">{members.map(member => <li key={member.user_id}>
          <div className="member-heading"><div><strong>{member.name}</strong>{member.user_id === viewerId && <span className="muted"> · Tú</span>}<p className="muted">{member.skills.slice(0, 3).join(" · ") || "Sin habilidades registradas"}</p></div><span className="badge">{labels[member.role]}</span></div>
          {isLeader && !needsMigration && member.role !== "leader" && <TeamForm projectId={projectId} buttonLabel="Actualizar rol" className="role-form">
            <input type="hidden" name="operation" value="role" /><input type="hidden" name="userId" value={member.user_id} />
            <label>Rol de {member.name}<select name="role" defaultValue={member.role}><option value="member">Integrante</option><option value="supervisor">Supervisor</option></select></label>
          </TeamForm>}
        </li>)}</ul>
        <div className="approval-settings"><h3>Aprobación final</h3>
          <p>Actualmente corresponde al <strong>{approvalMode === "supervisor" ? "supervisor" : "líder"}</strong>.</p>
          {isLeader && !needsMigration && <TeamForm projectId={projectId} buttonLabel="Guardar aprobación">
            <input type="hidden" name="operation" value="approval" />
            <label>Quién otorga el visto bueno definitivo<select name="approval" defaultValue={approvalMode}><option value="leader">Líder</option><option value="supervisor" disabled={!hasSupervisor}>Supervisor</option></select></label>
            {!hasSupervisor && <p className="muted">Un supervisor debe aceptar su invitación antes de poder elegirlo como aprobador final.</p>}
          </TeamForm>}
          <p className="muted">Esta configuración se aplica a las nuevas entregas que se envíen a revisión. Las revisiones de la SI y del líder son obligatorias.</p>
        </div>
      </div>
      {isLeader && !needsMigration && <div className="panel" id="invitar-personas"><h3>Añadir personas</h3><p className="muted">Añade hasta 10 personas a la vez, asigna sus roles y comparte el enlace de cada una. Se incorporan al proyecto cuando aceptan su invitación.</p><BulkInvite key={projectId} projectId={projectId} pendingIds={invitations.map(invitation => invitation.id)} />
        {invitations.length > 0 && <div className="pending-invitations"><h3>Invitaciones pendientes</h3><ul className="member-list">{invitations.map(invitation => <li key={invitation.id}><strong className="wrap">{invitation.email}</strong><p className="muted">{labels[invitation.role]} · Vence el {new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "America/Mexico_City" }).format(new Date(invitation.expires_at))}</p><TeamForm projectId={projectId} buttonLabel="Revocar invitación"><input type="hidden" name="operation" value="revoke" /><input type="hidden" name="invitationId" value={invitation.id} /></TeamForm></li>)}</ul></div>}
        <p className="muted">Los enlaces usan la dirección desde la que estás trabajando. Créelos desde la aplicación publicada en Render para invitar a personas desde otros equipos. Las invitaciones no se envían por correo automáticamente.</p>
      </div>}
    </div>
  </section>;
}

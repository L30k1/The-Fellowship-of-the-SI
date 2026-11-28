"use client";

import { useActionState, useEffect, useState } from "react";
import type { TeamActionState } from "@/modules/team/schemas";
import { manageTeam } from "./actions";

function InvitationLink({ path, email }: { path: string; email: string }) {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => { setOrigin(window.location.origin); }, []);
  async function copy() {
    try { await navigator.clipboard.writeText(new URL(path, window.location.origin).href); setCopied(true); }
    catch { setCopied(false); }
  }
  return <div className="invitation-result"><label>Enlace para {email}<input readOnly value={`${origin}${path}`} onFocus={event => event.currentTarget.select()} /></label><button type="button" className="secondary" onClick={copy}>Copiar enlace</button><p role="status" className="muted">{copied ? "Enlace copiado. Compártelo con esta persona." : "También puedes seleccionar el enlace y copiarlo manualmente."}</p></div>;
}

export function BulkInvite({ projectId, pendingIds }: { projectId: string; pendingIds: string[] }) {
  const [people, setPeople] = useState([{ email: "", role: "member" }]);
  const [state, action, pending] = useActionState(manageTeam.bind(null, projectId), {} as TeamActionState);
  function change(index: number, field: "email" | "role", value: string) { setPeople(current => current.map((person, i) => i === index ? { ...person, [field]: value } : person)); }
  return <div><form action={action} className="form-stack">
    <input type="hidden" name="operation" value="invite-many" /><input type="hidden" name="invitations" value={JSON.stringify(people)} />
    {people.map((person, index) => <fieldset className="invite-person" key={index}><legend>Persona {index + 1}</legend>
      <label>Correo electrónico<input type="email" required maxLength={254} autoComplete="off" value={person.email} onChange={event => change(index, "email", event.target.value)} placeholder="persona@institucion.com" /></label>
      <label>Rol en el proyecto<select value={person.role} onChange={event => change(index, "role", event.target.value)}><option value="member">Integrante</option><option value="supervisor">Supervisor · docente o jefe</option></select></label>
      {people.length > 1 && <button type="button" className="secondary" disabled={pending} onClick={() => setPeople(current => current.filter((_, i) => i !== index))}>Quitar de la lista</button>}
    </fieldset>)}
    <button type="button" className="secondary" disabled={pending || people.length >= 10} onClick={() => setPeople(current => [...current, { email: "", role: "member" }])}>Añadir otra persona</button>
    <button disabled={pending}>{pending ? "Creando invitaciones…" : people.length === 1 ? "Invitar persona" : `Invitar a ${people.length} personas`}</button>
    {state.error && <p role="alert" className="form-error">{state.error}</p>}
  </form>
    {state.message && <p role="status" className="form-success">{state.message}</p>}
    {state.failures && state.failures.length > 0 && <div role="alert" className="form-error"><p>Estas invitaciones requieren atención:</p><ul>{state.failures.map(failure => <li className="wrap" key={failure}>{failure}</li>)}</ul></div>}
    {state.invitations?.map(invitation => <div className="created-invitation" key={invitation.id}><h4 className="wrap">{invitation.email} · {invitation.role === "supervisor" ? "Supervisor" : "Integrante"}</h4>{pendingIds.includes(invitation.id) ? <InvitationLink path={invitation.path} email={invitation.email} /> : <p className="muted">Esta invitación ya no está pendiente.</p>}</div>)}
    <p className="muted">Copia los enlaces antes de salir. Vencen en 7 días y cada uno requiere el correo confirmado de su destinatario. Si pierdes un enlace, revoca la invitación y genera otra.</p>
  </div>;
}

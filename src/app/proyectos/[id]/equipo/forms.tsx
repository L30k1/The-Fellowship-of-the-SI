"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { TeamActionState } from "@/modules/team/schemas";
import { manageTeam } from "./actions";

export function TeamForm({ projectId, children, buttonLabel, className = "form-stack" }: {
  projectId: string; children: ReactNode; buttonLabel: string; className?: string;
}) {
  const [state, action, pending] = useActionState(manageTeam.bind(null, projectId), {} as TeamActionState);
  return <form action={action} className={className}>
    {children}
    <button disabled={pending}>{pending ? "Guardando…" : buttonLabel}</button>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {state.message && <p className="form-success" role="status">{state.message}</p>}
  </form>;
}

export function InviteForm({ projectId, pendingIds }: { projectId: string; pendingIds: string[] }) {
  const [state, action, pending] = useActionState(manageTeam.bind(null, projectId), {} as TeamActionState);
  const [copy, setCopy] = useState({ path: "", url: "", copied: false });
  const active = state.invitationId && pendingIds.includes(state.invitationId);
  async function copyInvitation() {
    if (!state.invitationPath) return;
    const url = new URL(state.invitationPath, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopy({ path: state.invitationPath, url, copied: true });
    } catch { setCopy({ path: state.invitationPath, url, copied: false }); }
  }
  return <form action={action} className="form-stack">
    <input type="hidden" name="operation" value="invite" />
    <label>Correo de la persona invitada<input name="email" type="email" required maxLength={254} autoComplete="off" placeholder="persona@institucion.com" /></label>
    <label>Rol al incorporarse<select name="role"><option value="member">Integrante</option><option value="supervisor">Supervisor</option></select></label>
    <button disabled={pending}>{pending ? "Creando invitación…" : "Crear enlace de invitación"}</button>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {active && state.invitationPath && <div className="invitation-result">
      <p role="status">{state.message}</p>
      <button type="button" className="secondary" onClick={copyInvitation}>Copiar enlace</button>
      {copy.path === state.invitationPath && <>
        <label>Enlace para compartir<input readOnly value={copy.url} onFocus={event => event.currentTarget.select()} /></label>
        <p role="status" className="muted">{copy.copied ? "Enlace copiado." : "Selecciona el enlace y cópialo manualmente."}</p>
      </>}
    </div>}
    {state.invitationId && !active && <p className="muted" role="status">La invitación creada ya no está pendiente.</p>}
    <p className="muted">El enlace vence en 7 días y solo puede aceptarlo una cuenta con ese correo confirmado. Cópialo antes de salir de esta página; si lo pierdes, revoca la invitación y crea otra.</p>
  </form>;
}

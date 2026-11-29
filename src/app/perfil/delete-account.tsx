"use client";

import { useActionState, useState } from "react";
import { deleteAccount } from "./actions";

export function DeleteAccount() {
  const [confirmation, setConfirmation] = useState("");
  const [state, action, pending] = useActionState(deleteAccount, {});
  return <section className="panel account-deletion" aria-labelledby="delete-account-title">
    <h2 id="delete-account-title">Borrar cuenta</h2>
    <p>Esta acción es permanente. Se borrarán tu cuenta, tu perfil y los proyectos donde seas la única persona.</p>
    <p>Los proyectos compartidos, sus mensajes y entregas se conservarán sin tu perfil. Tus actividades quedarán sin responsable y, si eres líder, el liderazgo pasará a otro integrante. Si sale el último supervisor, las entregas pendientes volverán a revisión y el líder asumirá la aprobación final.</p>
    <details className="disclosure"><summary>Quiero borrar mi cuenta</summary>
      <form action={action} className="form-stack">
        <label>Escribe BORRAR MI CUENTA para confirmar<input name="confirmation" value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" required /></label>
        <button className="danger" disabled={pending || confirmation !== "BORRAR MI CUENTA"}>{pending ? "Borrando cuenta…" : "Borrar mi cuenta definitivamente"}</button>
        {state.error && <p className="form-error" role="alert">{state.error}</p>}
      </form>
    </details>
  </section>;
}

"use client";

import { useActionState } from "react";
import type { TeamActionState } from "@/modules/team/schemas";
import { acceptInvitation } from "./actions";

export function AcceptForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInvitation, {} as TeamActionState);
  return <form action={action} className="form-stack">
    <input type="hidden" name="token" value={token} />
    <button disabled={pending}>{pending ? "Comprobando invitación…" : "Aceptar invitación"}</button>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
  </form>;
}

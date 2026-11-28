"use client";
import { useActionState } from "react";
import { confirmEmail } from "./actions";

export function ConfirmEmailForm({ tokenHash, type, next }: { tokenHash: string; type: string; next: string }) {
  const [state, action, pending] = useActionState(confirmEmail, {} as { error?: string });
  return <form action={action} className="form-stack"><input type="hidden" name="token_hash" value={tokenHash} /><input type="hidden" name="type" value={type} /><input type="hidden" name="next" value={next} />
    <button disabled={pending}>{pending ? "Confirmando correo…" : "Confirmar correo y continuar"}</button>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
  </form>;
}

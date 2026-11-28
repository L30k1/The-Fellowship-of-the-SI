import { authenticate, signOut } from "./actions";
import { isConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { safeInvitationPath } from "@/modules/team/schemas";

export default async function Access({ searchParams }: { searchParams: Promise<{ mensaje?: string; next?: string }> }) {
  const { mensaje, next: requestedNext } = await searchParams;
  const next = safeInvitationPath(requestedNext);
  const configured = isConfigured();
  const user = configured ? (await (await createClient()).auth.getUser()).data.user : null;
  return <section className="narrow">
    <p className="eyebrow">TU ESPACIO DE TRABAJO</p><h1>Bienvenido a Fellowship.</h1>
    <p className="muted">Accede a tus proyectos o crea tu cuenta para comenzar.</p>
    {next && <p className="notice">Después de iniciar sesión podrás continuar con tu invitación.</p>}
    {mensaje && <p className="notice" role="status">{mensaje}</p>}
    {!configured && <p className="notice">El acceso estará disponible al configurar Supabase. Consulta el README del proyecto.</p>}
    {user ? <div className="panel form-stack">
      <p>Sesión iniciada como {user.email}</p>
      {next && <Link className="button" href={next}>Continuar con mi invitación</Link>}
      <form action={signOut}>{next && <input type="hidden" name="next" value={next} />}<button>Cerrar sesión</button></form>
    </div> : <form action={authenticate} className="panel form-stack">
      {next && <input type="hidden" name="next" value={next} />}
      <label>Correo electrónico<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
      <label>Contraseña<input name="password" type="password" autoComplete="current-password" required minLength={8} maxLength={128} /></label>
      <button name="intent" value="login" disabled={!configured}>Iniciar sesión</button>
      <button className="secondary" name="intent" value="register" disabled={!configured}>Crear cuenta</button>
      <button className="secondary" name="intent" value="resend" formNoValidate disabled={!configured}>Reenviar confirmación</button>
      <p className="muted">Usa al menos 8 caracteres. El registro puede requerir confirmación por correo.</p>
    </form>}
  </section>;
}

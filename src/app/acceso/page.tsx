import { authenticate, signOut } from "./actions";
import { isConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";

export default async function Access({ searchParams }: { searchParams: Promise<{ mensaje?: string }> }) {
  const { mensaje } = await searchParams;
  const configured = isConfigured();
  const user = configured ? (await (await createClient()).auth.getUser()).data.user : null;
  return <section className="narrow"><p className="eyebrow">TU ESPACIO DE TRABAJO</p><h1>Bienvenido a Fellowship.</h1><p className="muted">Accede a tus proyectos o crea tu cuenta para comenzar.</p>{mensaje && <p className="notice" role="status">{mensaje}</p>}{!configured && <p className="notice">El acceso estará disponible al configurar Supabase. Consulta el README del proyecto.</p>}{user ? <div className="panel"><p>Sesión iniciada como {user.email}</p><form action={signOut}><button>Cerrar sesión</button></form></div> : <form action={authenticate} className="panel form-stack"><label>Correo electrónico<input name="email" type="email" autoComplete="email" required maxLength={254} /></label><label>Contraseña<input name="password" type="password" autoComplete="current-password" required minLength={8} maxLength={128} /></label><button name="intent" value="login" disabled={!configured}>Iniciar sesión</button><button className="secondary" name="intent" value="register" disabled={!configured}>Crear cuenta</button><p className="muted">Usa al menos 8 caracteres. El registro puede requerir confirmación por correo.</p></form>}</section>;
}

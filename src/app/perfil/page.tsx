import { requireUser } from "@/lib/session";
import { saveProfile } from "./actions";
import { DeleteAccount } from "./delete-account";

export default async function Profile({ searchParams }: { searchParams: Promise<{ mensaje?: string }> }) {
  const { client, user } = await requireUser(true);
  const { data: profile, error } = await client.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const { mensaje } = await searchParams;
  return <section className="narrow"><p className="eyebrow">CAPACIDADES Y EXPERIENCIA</p><h1>Mi perfil</h1><p className="muted">Dale contexto a tu equipo sobre lo que sabes y cómo contribuyes.</p>{mensaje && <p className="notice" role="status">{mensaje}</p>}{error ? <p role="alert" className="notice">No pudimos cargar tu perfil. Comprueba que se aplicó la migración e intenta de nuevo.</p> : <form action={saveProfile} className="panel form-stack"><label>Nombre completo<input name="full_name" defaultValue={profile?.full_name ?? ""} required minLength={2} maxLength={120} /></label><label>Correo<input value={user.email ?? ""} readOnly /></label><label>Empresa o institución<input name="organization" defaultValue={profile?.organization ?? ""} maxLength={160} /></label><label>Formación académica<textarea name="education" defaultValue={profile?.education ?? ""} maxLength={1000} /></label><label>Habilidades técnicas y personales<input name="skills" defaultValue={profile?.skills?.join(", ") ?? ""} placeholder="Programación, comunicación, diseño…" maxLength={2000} /><span className="muted">Separa las habilidades con comas.</span></label><label>Roles habituales<input name="usual_roles" defaultValue={profile?.usual_roles ?? ""} maxLength={500} /></label><button>Guardar perfil</button></form>}<DeleteAccount /></section>;
}

import Link from "next/link";
import { requireUser } from "@/lib/session";
import { createProject } from "../actions";

export default async function NewProject({ searchParams }: { searchParams: Promise<{ mensaje?: string }> }) {
  await requireUser();
  const { mensaje } = await searchParams;
  return <section className="narrow"><Link className="text-link" href="/proyectos">← Mis proyectos</Link><div className="page-intro"><p className="eyebrow">EMPIEZA POR EL OBJETIVO</p><h1>Nuevo proyecto</h1><p className="muted">Crea el espacio de trabajo. Después podrás preparar el plan e invitar al equipo.</p></div>
    {mensaje && <p role="alert" className="notice">{mensaje}</p>}
    <form action={createProject} className="panel form-stack"><label>Nombre<input name="name" minLength={3} maxLength={120} required placeholder="¿Qué vamos a construir?" /></label><label>Entorno<select name="context"><option value="business">Empresarial</option><option value="academic">Académico</option></select></label><label>Objetivo y resultado esperado<textarea name="objective" rows={6} minLength={20} maxLength={5000} required placeholder="Describe el producto final y cómo sabremos que cumple su propósito." /></label><p className="muted">Serás el líder y podrás invitar a las demás personas.</p><button>Crear proyecto</button><Link className="text-link" href="/proyectos">Cancelar y volver</Link></form>
  </section>;
}

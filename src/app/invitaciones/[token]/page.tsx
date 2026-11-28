import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { isConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema } from "@/modules/team/schemas";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = {
  title: "Invitación al equipo · Fellowship",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Invitation({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!invitationTokenSchema.safeParse(token).success) notFound();
  const configured = isConfigured();
  const user = configured ? (await (await createClient()).auth.getUser()).data.user : null;
  const loginPath = `/acceso?next=${encodeURIComponent(`/invitaciones/${token}`)}`;
  return <section className="narrow">
    <p className="eyebrow">CONSTRUYAN EL SIGUIENTE AVANCE</p>
    <h1>Te invitaron a un equipo.</h1>
    <p className="muted">Acepta con la cuenta del correo al que se dirigió esta invitación. El proyecto y sus integrantes estarán disponibles después de comprobar tu acceso.</p>
    <div className="panel form-stack">
      {!configured ? <p role="status">La conexión con el espacio de trabajo todavía no está configurada.</p> : user ? <>
        <p>Estás usando <strong className="wrap">{user.email}</strong>.</p>
        <AcceptForm token={token} />
        <Link className="text-link" href={loginPath}>Usar otra cuenta</Link>
      </> : <>
        <h2>Primero, entra a tu cuenta.</h2>
        <p>Puedes iniciar sesión o registrarte. Si creas una cuenta, confirma tu correo y regresa a esta invitación.</p>
        <Link className="button" href={loginPath}>Iniciar sesión o crear cuenta</Link>
      </>}
      <p className="muted">El enlace tiene vigencia limitada. Si venció o fue revocado, solicita uno nuevo al líder.</p>
    </div>
  </section>;
}

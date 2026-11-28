import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { appOrigin } from "@/modules/auth/origin";
import { emailConfirmationSchema, safeAuthDestination, authMessage } from "@/modules/auth/confirmation";
import { ConfirmEmailForm } from "./form";

export const metadata: Metadata = { title: "Confirmar correo · Fellowship", referrer: "no-referrer", robots: { index: false, follow: false } };

export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ code?: string; token_hash?: string; type?: string; next?: string; error_code?: string }> }) {
  const params = await searchParams;
  let origin: string | undefined;
  try { origin = await appOrigin(); } catch { /* La pantalla puede explicar la configuración pendiente. */ }
  const next = safeAuthDestination(params.next, origin);
  if (params.code) {
    const query = new URLSearchParams({ code: params.code, next });
    redirect(`/auth/callback?${query}`);
  }
  const confirmation = emailConfirmationSchema.safeParse(params);
  const accessPath = next.startsWith("/invitaciones/") ? `/acceso?next=${encodeURIComponent(next)}` : "/acceso";
  return <section className="narrow"><p className="eyebrow">TU CUENTA DE FELLOWSHIP</p><h1>Confirma tu correo.</h1><div className="panel form-stack">
    {confirmation.success ? <><p>Confirma el correo asociado a este enlace para abrir tu sesión y continuar{next.startsWith("/invitaciones/") ? " con la invitación del equipo" : " con tu perfil"}.</p><ConfirmEmailForm tokenHash={confirmation.data.token_hash} type={confirmation.data.type} next={next} /></> : <p role="alert">{params.error_code ? authMessage(params.error_code) : "Este enlace está incompleto o ya no está disponible. Si tu correo ya se confirmó, inicia sesión; si no, solicita un enlace nuevo."}</p>}
    <Link className="text-link" href={accessPath}>Iniciar sesión o reenviar confirmación</Link>
  </div></section>;
}

import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";
import { safeInvitationPath } from "@/modules/team/schemas";

export default async function AuthPage({ searchParams }: { searchParams: Promise<{ redirect_url?: string }> }) {
  const next = safeInvitationPath((await searchParams).redirect_url);
  const otherUrl = next ? `/sign-in?redirect_url=${encodeURIComponent(next)}` : "/sign-in";
  return <section className="auth-screen"><p className="eyebrow">TU CUENTA DE FELLOWSHIP</p><h1>Crea tu cuenta</h1>
    {next && <p className="notice">Al terminar podrás aceptar la invitación de tu equipo.</p>}
    <Suspense fallback={<p role="status">Cargando acceso…</p>}>
      <SignUp path="/sign-up" routing="path" signInUrl={otherUrl} fallbackRedirectUrl="/perfil" {...(next ? { forceRedirectUrl: next } : {})} />
    </Suspense>
  </section>;
}

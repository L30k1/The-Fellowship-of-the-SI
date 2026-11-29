import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";
import { safeInvitationPath } from "@/modules/team/schemas";

export default async function AuthPage({ searchParams }: { searchParams: Promise<{ redirect_url?: string }> }) {
  const next = safeInvitationPath((await searchParams).redirect_url);
  const otherUrl = next ? `/sign-up?redirect_url=${encodeURIComponent(next)}` : "/sign-up";
  return <section className="auth-screen"><p className="eyebrow">TU CUENTA DE FELLOWSHIP</p><h1>Entra a tu espacio</h1>
    {next && <p className="notice">Al terminar podrás aceptar la invitación de tu equipo.</p>}
    <Suspense fallback={<p role="status">Cargando acceso…</p>}>
      <SignIn path="/sign-in" routing="path" signUpUrl={otherUrl} fallbackRedirectUrl="/proyectos" {...(next ? { forceRedirectUrl: next } : {})} />
    </Suspense>
  </section>;
}

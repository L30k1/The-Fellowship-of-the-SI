import { auth, currentUser } from "@clerk/nextjs/server";
import { SignOutButton } from "@clerk/nextjs";
import { redirect } from "next/navigation";
import Link from "next/link";
import { safeInvitationPath } from "@/modules/team/schemas";
import { DeleteAccount } from "@/app/perfil/delete-account";

export default async function Access({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeInvitationPath((await searchParams).next);
  const { userId } = await auth();
  const signInPath = next ? `/sign-in?redirect_url=${encodeURIComponent(next)}` : "/sign-in";
  if (!userId) redirect(signInPath);
  const user = await currentUser();
  return <section className="narrow"><p className="eyebrow">TU CUENTA DE FELLOWSHIP</p><h1>Tu sesión</h1><div className="panel form-stack">
    <p>Sesión iniciada como {user?.primaryEmailAddress?.emailAddress}.</p>
    <Link className="button" href={next ?? "/proyectos"}>{next ? "Continuar con mi invitación" : "Abrir mis proyectos"}</Link>
    <Link className="text-link" href="/perfil">Editar mi perfil</Link>
    <SignOutButton redirectUrl={signInPath}><button className="secondary">Cerrar sesión</button></SignOutButton>
  </div><DeleteAccount /></section>;
}

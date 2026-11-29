import { ClerkProvider } from "@clerk/nextjs";
import { esMX } from "@clerk/localizations";
import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fellowship · Gestión de proyectos con SI",
  description: "Un espacio para coordinar equipos, decisiones y entregas.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es"><body><ClerkProvider localization={esMX} signInUrl="/sign-in" signUpUrl="/sign-up" signInFallbackRedirectUrl="/proyectos" signUpFallbackRedirectUrl="/perfil">
    <a className="skip-link" href="#contenido-principal">Saltar al contenido</a>
    <header className="topbar"><Link href="/" className="brand"><span className="brand-icon">F</span>Fellowship<span className="brand-tag">SI</span></Link><nav aria-label="Navegación principal"><Link href="/proyectos">Proyectos</Link><Link href="/perfil">Mi perfil</Link><Link href="/acceso">Cuenta</Link></nav></header>
    <main id="contenido-principal">{children}</main><footer>Fellowship · Un objetivo compartido. Cada avance cuenta.</footer>
  </ClerkProvider></body></html>;
}
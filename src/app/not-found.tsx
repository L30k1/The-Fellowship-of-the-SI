import Link from "next/link";
export default function NotFound() {
  return <section className="narrow"><h1>Este espacio no está disponible.</h1><p>Puede que no exista o que tu cuenta no tenga acceso.</p><Link className="button" href="/proyectos">Ver mis proyectos</Link></section>;
}

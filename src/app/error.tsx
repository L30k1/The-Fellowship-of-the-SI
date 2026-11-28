"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <section className="narrow"><h1>No pudimos cargar este espacio.</h1><p>Revisa la conexión y vuelve a intentarlo.</p><button onClick={reset}>Volver a intentar</button></section>;
}

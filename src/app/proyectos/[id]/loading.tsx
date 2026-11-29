export default function ProjectSectionLoading() {
  return <section className="section-loading" role="status" aria-live="polite" aria-label="Cargando sección">
    <p className="eyebrow">ABRIENDO SECCIÓN</p><div className="skeleton skeleton-title" aria-hidden="true" />
    <p className="muted">Cargando la información del proyecto…</p>
    <div className="skeleton-grid" aria-hidden="true"><div className="skeleton skeleton-panel" /><div className="skeleton skeleton-panel" /></div>
  </section>;
}

"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const sections = [
  { path: "", label: "Resumen", hint: "Objetivo y siguiente paso", icon: "01" },
  { path: "/tareas", label: "Actividades", hint: "Tablero y entregas", icon: "02" },
  { path: "/si", label: "Plan con SI", hint: "Propuestas y análisis", icon: "03" },
  { path: "/equipo", label: "Equipo", hint: "Personas e invitaciones", icon: "04" },
  { path: "/conversacion", label: "Conversación", hint: "Acuerdos del proyecto", icon: "05" },
  { path: "/historial", label: "Historial", hint: "Cambios y decisiones", icon: "06" },
];

export function ProjectNavigation({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const base = `/proyectos/${projectId}`;
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    navigation.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);
  return <nav ref={navigation} className="project-sections" aria-label="Secciones del proyecto">
    <p className="eyebrow">EN ESTE PROYECTO</p>
    <div className="project-section-links">{sections.map(section => {
      const href = `${base}${section.path}`;
      const active = section.path ? pathname === href || pathname.startsWith(`${href}/`) : pathname === base;
      return <Link key={section.path} href={href} aria-current={active ? "page" : undefined} className={active ? "section-link is-active" : "section-link"}>
        <span className="section-index" aria-hidden="true">{section.icon}</span><span><strong>{section.label}</strong><small>{section.hint}</small></span>
      </Link>;
    })}</div>
  </nav>;
}

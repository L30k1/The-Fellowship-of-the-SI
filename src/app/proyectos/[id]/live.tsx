"use client";
import { useAuth } from "@clerk/nextjs";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LiveProject({ projectId }: { projectId: string }) {
  const router = useRouter();
  const { getToken } = useAuth();
  const [connected, setConnected] = useState(false);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    const client = createClient(getToken);
    let refreshTimer: ReturnType<typeof setTimeout>;
    const channel = client.channel(`project-events:${projectId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "project_events", filter: `project_id=eq.${projectId}` }, () => {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => router.refresh(), 500);
      })
      .subscribe(status => setConnected(status === "SUBSCRIBED"));
    return () => { clearTimeout(refreshTimer); void client.removeChannel(channel); };
  }, [projectId, router, getToken]);
  return <div className="live-controls"><span className="muted" role="status">{connected ? "Seguimiento en vivo" : "Puedes actualizar para ver cambios"}</span><button className="secondary" disabled={pending} onClick={() => startTransition(() => router.refresh())}>{pending ? "Actualizando…" : "Actualizar"}</button></div>;
}

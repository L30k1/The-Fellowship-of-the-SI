import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store" };
  const { id } = await params;
  const ids = z.array(z.uuid()).min(1).max(3).safeParse(new URL(request.url).searchParams.getAll("run"));
  if (!z.uuid().safeParse(id).success || !ids.success) return NextResponse.json({ error: "Solicitud inválida" }, { status: 400, headers });
  if (!(await auth()).userId) return NextResponse.json({ error: "Sesión requerida" }, { status: 401, headers });
  const { client } = await requireUser();
  // The caller's token and RLS limit results to the current project membership.
  // No results, manifests, file content, or administrative credentials are sent.
  const { data, error } = await client.from("si_runs").select("id,status,attempts,updated_at")
    .eq("project_id", id).in("id", [...new Set(ids.data)]);
  if (error) return NextResponse.json({ error: "No se pudo consultar el estado" }, { status: 503, headers });
  return NextResponse.json({ runs: data ?? [] }, { headers });
}

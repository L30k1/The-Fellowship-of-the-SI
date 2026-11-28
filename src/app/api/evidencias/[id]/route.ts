import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/session";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Archivo no disponible." }, { status: 404 });
  const { client } = await requireUser();
  const { data: evidence, error } = await client.from("task_evidence").select("storage_path,file_name").eq("id", id).maybeSingle();
  if (error || !evidence?.storage_path) return NextResponse.json({ error: "Archivo no disponible." }, { status: 404 });
  const { data, error: storageError } = await client.storage.from("fellowship-evidence").createSignedUrl(evidence.storage_path, 60, { download: evidence.file_name ?? "evidencia" });
  if (storageError || !data) return NextResponse.json({ error: "No se pudo descargar el archivo." }, { status: 503 });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}

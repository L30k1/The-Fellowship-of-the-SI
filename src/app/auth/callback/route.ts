import { NextResponse } from "next/server";
import { safeInvitationPath } from "@/modules/team/schemas";

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const next = safeInvitationPath(incoming.searchParams.get("next"));
  return NextResponse.redirect(new URL(next ? `/acceso?next=${encodeURIComponent(next)}` : "/sign-in", incoming.origin), {
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}

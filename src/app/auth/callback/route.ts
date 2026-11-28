import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/config";
import { appOrigin } from "@/modules/auth/origin";
import { exchangeConfirmationCode, safeAuthDestination, authCallbackDestination } from "@/modules/auth/confirmation";

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  let origin: string;
  try { origin = await appOrigin(); }
  catch { return NextResponse.json({ error: "Configura la URL pública de la aplicación en Render." }, { status: 503 }); }
  const next = safeAuthDestination(incoming.searchParams.get("next"), origin);
  let success = false;
  if (isConfigured()) {
    const client = await createClient();
    success = await exchangeConfirmationCode(incoming.searchParams.get("code"), code => client.auth.exchangeCodeForSession(code));
  }
  const destination = authCallbackDestination(origin, next, success);
  return NextResponse.redirect(destination, { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}

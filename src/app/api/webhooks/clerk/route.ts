import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { deleteClerkAccountData } from "@/modules/auth/delete-clerk-account";
import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  const issuer = process.env.CLERK_ISSUER_URL;
  if (!issuer || !process.env.CLERK_WEBHOOK_SIGNING_SECRET) return new Response("Webhook sin configurar", { status: 503 });
  let event;
  try { event = await verifyWebhook(request); }
  catch { return new Response("Firma inválida", { status: 400 }); }
  if (event.type === "user.deleted" && event.data.id) {
    try { await deleteClerkAccountData(event.data.id, issuer); }
    catch { return new Response("Reintenta la limpieza de cuenta", { status: 503 }); }
  }
  return new Response(null, { status: 204 });
}

import "server-only";
import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isConfigured } from "@/lib/config";

export const requireUser = cache(async function requireUser(forceFreshIdentity = false) {
  if (!isConfigured()) redirect("/");
  const session = await auth();
  if (!session.userId) redirect("/sign-in");
  const client = await createClient();
  const { data: identity, error: identityError } = await client.rpc("get_app_session_identity")
    .maybeSingle<{ id: string; email: string | null; needs_refresh: boolean }>();
  if (identityError && !["PGRST202", "42883"].includes(identityError.code)) throw new Error("No se pudo comprobar tu cuenta.");
  if (identity && !identity.needs_refresh && !forceFreshIdentity) {
    return { client, user: { id: identity.id, email: identity.email, clerkId: session.userId } };
  }
  // Refresh profile details at most every five minutes; membership and tokens
  // are still checked on every request. Invitations explicitly force freshness.
  const user = await currentUser();
  if (!user) redirect("/sign-in");
  const email = user.emailAddresses.find(item => item.id === user.primaryEmailAddressId);
  const issuer = session.sessionClaims?.iss;
  if (typeof issuer !== "string") throw new Error("No se pudo verificar la sesión de Clerk.");
  // Provision exclusively from Clerk's verified server identity, never form data.
  const { data: id, error } = await createAdminClient().rpc("sync_clerk_user", {
    clerk_id: user.id, clerk_issuer: issuer,
    verified_email: email?.verification?.status === "verified" ? email.emailAddress.toLowerCase() : null,
  });
  if (error || typeof id !== "string") throw new Error("No se pudo vincular tu cuenta. Comprueba la migración y la integración de Clerk con Supabase.");
  return { client, user: { id, email: email?.emailAddress ?? null, clerkId: user.id } };
});

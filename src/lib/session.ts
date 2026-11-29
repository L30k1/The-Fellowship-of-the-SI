import "server-only";
import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isConfigured } from "@/lib/config";

export const requireUser = cache(async function requireUser() {
  if (!isConfigured()) redirect("/");
  const session = await auth();
  if (!session.userId) redirect("/sign-in");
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
  return { client: await createClient(), user: { id, email: email?.emailAddress ?? null, clerkId: user.id } };
});

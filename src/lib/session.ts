import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/config";
import { cache } from "react";

export const requireUser = cache(async function requireUser() {
  if (!isConfigured()) redirect("/");
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect("/acceso");
  return { client, user };
});

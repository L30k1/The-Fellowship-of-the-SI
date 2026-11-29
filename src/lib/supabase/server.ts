import "server-only";
import { auth } from "@clerk/nextjs/server";
import { createClient as supabaseClient } from "@supabase/supabase-js";
import { supabaseConfig } from "@/lib/config";

export async function createClient() {
  const session = await auth();
  const { url, key } = supabaseConfig();
  return supabaseClient(url, key, {
    accessToken: () => session.getToken(),
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

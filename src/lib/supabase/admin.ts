import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseConfig } from "@/lib/config";

export function createAdminClient() {
  const { url } = supabaseConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Configura SUPABASE_SECRET_KEY para vincular las cuentas de Clerk.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

"use client";
import { createClient as supabaseClient } from "@supabase/supabase-js";
import { supabaseConfig } from "@/lib/config";

export function createClient(getToken: () => Promise<string | null>) {
  const { url, key } = supabaseConfig();
  return supabaseClient(url, key, {
    accessToken: getToken,
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

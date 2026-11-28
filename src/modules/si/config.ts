import "server-only";

export function isSIConfigured() {
  return Boolean(process.env.SI_API_KEY && process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL);
}
export function siConfig() {
  if (!isSIConfigured()) throw new Error("SI_NOT_CONFIGURED");
  return { apiKey: process.env.SI_API_KEY!, databaseKey: process.env.SUPABASE_SECRET_KEY!, model: process.env.SI_MODEL || "gemini-4-hydrogen" };
}

import { redirect } from "next/navigation";
import { safeInvitationPath } from "@/modules/team/schemas";

// Legacy links no longer establish Supabase Auth sessions.
export default async function LegacyConfirmation({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeInvitationPath((await searchParams).next);
  redirect(next ? `/acceso?next=${encodeURIComponent(next)}` : "/sign-in");
}

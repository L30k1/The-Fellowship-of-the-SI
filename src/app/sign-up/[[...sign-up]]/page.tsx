import { redirect } from "next/navigation";
import { safeInvitationPath } from "@/modules/team/schemas";

export default async function AccessAlias({ searchParams }: { searchParams: Promise<{ next?: string; redirect_url?: string }> }) {
  const params = await searchParams;
  const next = safeInvitationPath(params.next) ?? safeInvitationPath(params.redirect_url);
  redirect(next ? `/acceso?next=${encodeURIComponent(next)}` : "/acceso");
}

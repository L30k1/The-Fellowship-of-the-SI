import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Shared by explicit account deletion and signed Clerk deletion webhooks.
// Storage is removed through its API; the final database operation rechecks
// ownership and refuses deletion if new private files appeared meanwhile.
export async function deleteClerkAccountData(clerkId: string, issuer: string) {
  const admin = createAdminClient();
  const { data: account, error: lookupError } = await admin.from("app_users").select("id")
    .eq("clerk_user_id", clerkId).eq("clerk_issuer", issuer).maybeSingle();
  if (lookupError) throw new Error("ACCOUNT_LOOKUP_FAILED");
  if (account) {
    const { data: files, error } = await admin.rpc("clerk_account_files", { target_user: account.id });
    if (error) throw new Error("ACCOUNT_FILES_FAILED");
    const buckets = new Map<string, string[]>();
    for (const file of (files ?? []) as { bucket_id: string; name: string }[]) {
      const paths = buckets.get(file.bucket_id) ?? [];
      paths.push(file.name); buckets.set(file.bucket_id, paths);
    }
    for (const [bucket, paths] of buckets) for (let offset = 0; offset < paths.length; offset += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(offset, offset + 100));
      if (error) throw new Error("ACCOUNT_FILES_FAILED");
    }
  }
  const { error } = await admin.rpc("delete_clerk_user", { clerk_id: clerkId, clerk_issuer: issuer });
  if (error) throw new Error("ACCOUNT_DELETE_FAILED");
}

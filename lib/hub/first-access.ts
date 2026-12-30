import { createClient } from "../supabase/server";

type HubClient = NonNullable<Awaited<ReturnType<typeof createClient>>>;

export async function getFirstAccessStatus(supabase: HubClient, userId: string) {
  const { data, error } = await supabase.from("hub_contact_preferences")
    .select("first_access_seen_at").eq("user_id", userId).maybeSingle();
  return { seen: Boolean(data?.first_access_seen_at), error };
}

export async function markFirstAccessSeen(supabase: HubClient, userId: string) {
  const { error } = await supabase.from("hub_contact_preferences").upsert({
    user_id: userId,
    first_access_seen_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  return !error;
}

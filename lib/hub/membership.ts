import { redirect } from "next/navigation";
import { createClient } from "../supabase/server";

export async function requireHubMembership() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: identity } = await supabase.auth.getClaims();
  const userId = identity?.claims.sub;
  if (!userId) redirect("/login");

  const { data: memberships, error } = await supabase.from("hub_memberships")
    .select("organization_id, display_name, role, hub_organizations!inner(id)")
    .eq("user_id", userId).eq("is_active", true).limit(2);
  if (error || (memberships && memberships.length > 1)) {
    throw new Error("Não foi possível carregar o vínculo com a equipe.");
  }
  if (!memberships?.length) redirect("/login?erro=equipe");

  return { supabase, userId, membership: memberships[0], loginEmail: identity?.claims.email ?? null };
}

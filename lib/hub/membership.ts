import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "../supabase/server";

export const requireHubIdentity = cache(async function requireHubIdentity() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: identity } = await supabase.auth.getClaims();
  const userId = identity?.claims.sub;
  if (!userId) redirect("/login");

  return { supabase, userId, loginEmail: identity?.claims.email ?? null };
});

export async function requireHubMembership() {
  const { supabase, userId, loginEmail } = await requireHubIdentity();
  const { data: memberships, error } = await supabase.from("hub_memberships")
    .select("organization_id, display_name, role, hub_organizations!inner(id)")
    .eq("user_id", userId).eq("is_active", true).limit(2);
  if (error || (memberships && memberships.length > 1)) {
    throw new Error("Não foi possível carregar o vínculo com a equipe.");
  }
  if (!memberships?.length) redirect("/login?erro=equipe");

  return { supabase, userId, membership: memberships[0], loginEmail };
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireHubMembership } from "../../lib/hub/membership";
import { isTaskId } from "../../lib/hub/tasks";

async function markNoticesRead(id?: string) {
  const { supabase, userId, membership } = await requireHubMembership();
  if (id !== undefined && !isTaskId(id)) redirect("/notificacoes?erro=1");
  let request = supabase.from("hub_notifications").update({ read_at: new Date().toISOString() })
    .eq("recipient_id", userId).eq("organization_id", membership.organization_id).is("read_at", null);
  if (id) request = request.eq("id", id);
  const { error } = await request;
  if (error) redirect("/notificacoes?erro=1");
  revalidatePath("/notificacoes");
  revalidatePath("/dashboard");
  redirect("/notificacoes");
}

export async function markAllNoticesRead() {
  await markNoticesRead();
}

export async function markNoticeRead(id: string) {
  if (!isTaskId(id)) redirect("/notificacoes?erro=1");
  await markNoticesRead(id);
}

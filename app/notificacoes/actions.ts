"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireHubMembership } from "../../lib/hub/membership";
import { isTaskId } from "../../lib/hub/tasks";

async function markNoticesRead(page: number, id?: string) {
  const params = new URLSearchParams();
  if (Number.isInteger(page) && page > 1 && page <= 999999) params.set("pagina", String(page));
  const path = () => params.size ? `/notificacoes?${params}` : "/notificacoes";
  const failure = () => {
    params.set("erro", "1");
    redirect(path());
  };
  const { supabase, userId, membership } = await requireHubMembership();
  if (id !== undefined && !isTaskId(id)) failure();
  let request = supabase.from("hub_notifications").update({ read_at: new Date().toISOString() })
    .eq("recipient_id", userId).eq("organization_id", membership.organization_id).is("read_at", null);
  if (id) request = request.eq("id", id);
  const { error } = await request;
  if (error) failure();
  revalidatePath("/notificacoes");
  revalidatePath("/dashboard");
  redirect(path());
}

export async function markAllNoticesRead(page: number) {
  await markNoticesRead(page);
}

export async function markNoticeRead(id: string, page: number) {
  await markNoticesRead(page, id);
}

"use server";

import { revalidatePath } from "next/cache";
import { requireHubMembership } from "../../lib/hub/membership";
import { isTaskId } from "../../lib/hub/tasks";

export async function sendMessage(thread: string, messageId: string, _previous: { error: string; sent: string }, form: FormData) {
  const { supabase, userId, membership } = await requireHubMembership();
  if (!isTaskId(thread) || !isTaskId(messageId) || (membership.role !== "owner" && thread !== userId)) {
    return { error: "Você não tem acesso a esta conversa.", sent: "" };
  }
  const body = form.get("message");
  if (typeof body !== "string" || !body.trim() || body.trim().length > 2000) {
    return { error: "Escreva uma mensagem de até 2.000 caracteres.", sent: "" };
  }
  const { error } = await supabase.rpc("hub_send_message", {
    p_org: membership.organization_id, p_thread: thread, p_message: messageId, p_body: body,
  });
  if (error) return { error: "Não foi possível enviar a mensagem. Seu texto foi mantido.", sent: "" };
  revalidatePath(`/conversas/${thread}`);
  return { error: "", sent: messageId };
}

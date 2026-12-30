"use server";

import { revalidatePath } from "next/cache";
import { redirect, notFound } from "next/navigation";
import { requireHubMembership } from "../../lib/hub/membership";
import { isTaskId, parseTaskDate, requireHubOwner } from "../../lib/hub/tasks";

function taskError(error: { code: string; message: string }) {
  if (error.code === "40001") return "A tarefa mudou. Recarregue a página antes de tentar novamente.";
  if (error.code === "42501" || error.code === "P0002") return "Você não tem acesso a essa ação.";
  if (error.message === "hub_recent_reminder") return "Um lembrete já foi enviado no último minuto.";
  if (error.message === "hub_assignee") return "Escolha um responsável ativo da equipe.";
  if (error.message === "hub_production_after_publish") return "O prazo de produção precisa ser anterior ou igual à publicação agendada.";
  if (error.message === "hub_edit_reason") return "Informe o motivo para mudar o responsável ou o prazo.";
  if (error.message === "hub_reason") return "Informe o motivo do cancelamento.";
  return "Não foi possível atualizar a tarefa. Confira os dados e tente novamente.";
}

function refreshTask(taskId: string) {
  revalidatePath("/dashboard");
  revalidatePath("/notificacoes");
  revalidatePath("/historico");
  revalidatePath("/relatorios");
  revalidatePath("/marketing");
  revalidatePath(`/marketing/${taskId}`);
  revalidatePath(`/tarefas/${taskId}`);
}

export async function saveTask(
  taskId: string,
  version: number | null,
  _previous: { error: string },
  values: FormData,
) {
  const { supabase, membership } = await requireHubOwner();
  if (!isTaskId(taskId)) notFound();
  const title = values.get("title");
  const brief = values.get("brief");
  const assignee = values.get("assignee");
  const due = values.get("due");
  const reason = values.get("reason");
  const dueAt = typeof due === "string" ? parseTaskDate(due) : null;
  if (typeof title !== "string" || !title.trim() || title.trim().length > 160 ||
      typeof brief !== "string" || brief.length > 4000 || !isTaskId(assignee) || !dueAt) {
    return { error: "Informe um título, um responsável ativo e um prazo válido." };
  }

  const action = version === null ? "create" : "edit";
  const { error } = await supabase.rpc("hub_change_task", {
    p_org: membership.organization_id, p_action: action, p_task: taskId, p_version: version,
    p_title: title, p_brief: brief, p_assignee: assignee, p_due: dueAt,
    p_reason: version !== null && typeof reason === "string" ? reason : null,
  });
  if (error) return { error: taskError(error) };
  refreshTask(taskId);
  redirect(`/tarefas/${taskId}?status=${action}`);
}

export async function transitionTask(
  taskId: string,
  version: number,
  action: "remind" | "complete" | "cancel" | "start",
  _previous: { error: string },
  values: FormData,
) {
  const { supabase, membership } = await requireHubMembership();
  if (!isTaskId(taskId)) notFound();
  if (!["remind", "complete", "cancel", "start"].includes(action) ||
      (membership.role !== "owner" && action !== "complete" && action !== "start")) return { error: "Você não tem acesso a essa ação." };
  const reason = values.get("reason");
  if (action === "cancel" && (typeof reason !== "string" || !reason.trim() || reason.length > 500)) {
    return { error: "Informe um motivo de até 500 caracteres para cancelar." };
  }
  const { error } = action === "start" ?
    await supabase.rpc("hub_start_task", { p_org: membership.organization_id, p_task: taskId, p_version: version }) :
    await supabase.rpc("hub_change_task", {
      p_org: membership.organization_id, p_action: action, p_task: taskId, p_version: version,
      p_reason: action === "cancel" ? reason : null,
    });
  if (error) return { error: taskError(error) };
  refreshTask(taskId);
  redirect(`/tarefas/${taskId}?status=${action}`);
}

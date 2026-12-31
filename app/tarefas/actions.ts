"use server";

import { revalidatePath } from "next/cache";
import { redirect, notFound } from "next/navigation";
import { requireHubMembership } from "../../lib/hub/membership";
import { maxTaskResources, taskResourceUrl, type TaskResource } from "../../lib/hub/task-card";
import { isTaskId, parseTaskDate, requireHubOwner } from "../../lib/hub/tasks";

function taskError(error: { code: string; message: string }) {
  if (error.code === "40001") return "A tarefa mudou. Recarregue a página antes de tentar novamente.";
  if (error.code === "42501" || error.code === "P0002") return "Você não tem acesso a essa ação.";
  if (error.message === "hub_recent_reminder") return "Um lembrete já foi enviado no último minuto.";
  if (error.message === "hub_invalid_sector") return "Escolha um setor vinculado ao responsável.";
  if (error.message === "hub_invalid_links") return "Confira os links da tarefa.";
  if (error.message === "hub_review_required") return "Envie a versão para revisão antes de concluir a produção.";
  if (error.message === "hub_review_setup") return "Ajuste o prazo de revisão ou escolha um responsável diferente do revisor.";
  if (error.message === "hub_review_phase") return "A etapa atual não permite essa alteração.";
  if (error.message === "hub_assignee") return "Escolha um responsável ativo da equipe.";
  if (error.message === "hub_production_after_publish") return "O prazo de produção precisa ser anterior ou igual à publicação agendada.";
  if (error.message === "hub_edit_reason") return "Informe o motivo para mudar o responsável ou o prazo.";
  if (error.message === "hub_reason") return "Informe o motivo do cancelamento.";
  return "Não foi possível atualizar a tarefa. Confira os dados e tente novamente.";
}

function refreshTask(taskId: string) {
  revalidatePath("/dashboard");
  revalidatePath("/hoje");
  revalidatePath("/gargalos");
  revalidatePath("/notificacoes");
  revalidatePath("/historico");
  revalidatePath("/relatorios");
  revalidatePath("/marketing");
  revalidatePath(`/marketing/${taskId}`);
  revalidatePath(`/marketing/captacoes/${taskId}`);
  revalidatePath("/marketing/clientes/[id]", "page");
  revalidatePath("/marketing/clientes/[id]/plano", "page");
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

  const sector = values.get("sector");
  if (sector !== "" && !isTaskId(sector)) return { error: "Selecione um setor válido." };
  const labels = values.getAll("linkLabel");
  const urls = values.getAll("linkUrl");
  if (labels.length !== urls.length || labels.length > maxTaskResources) return { error: "Confira os links da tarefa." };
  const links: TaskResource[] = [];
  for (const [index, value] of urls.entries()) {
    const label = labels[index];
    if (typeof label !== "string" || typeof value !== "string") return { error: "Confira os links da tarefa." };
    if (!label.trim() && !value.trim()) continue;
    const url = taskResourceUrl(value.trim());
    if (!label.trim() || label.trim().length > 80 || !url) return { error: "Informe um nome e uma URL HTTP ou HTTPS para cada link." };
    links.push({ label: label.trim(), url });
  }

  const action = version === null ? "create" : "edit";
  const { error } = await supabase.rpc("hub_save_task_details", {
    p_org: membership.organization_id, p_action: action, p_task: taskId, p_version: version,
    p_title: title, p_brief: brief, p_assignee: assignee, p_due: dueAt,
    p_reason: version !== null && typeof reason === "string" ? reason : null,
    p_sector: sector || null, p_links: links,
  });
  if (error) return { error: taskError(error) };
  refreshTask(taskId);
  redirect(`/tarefas/${taskId}?status=${action}`);
}

export async function transitionTask(
  taskId: string,
  version: number,
  action: "remind" | "complete" | "start",
) {
  const { supabase, membership } = await requireHubMembership();
  if (!isTaskId(taskId)) notFound();
  if (!["remind", "complete", "start"].includes(action) ||
      (membership.role !== "owner" && action === "remind")) return { error: "Você não tem acesso a essa ação." };
  const { error } = action === "start" ?
    await supabase.rpc("hub_start_task", { p_org: membership.organization_id, p_task: taskId, p_version: version }) :
    await supabase.rpc("hub_change_task", {
      p_org: membership.organization_id, p_task: taskId, p_action: action, p_version: version,
    });
  if (error) return { error: taskError(error) };
  refreshTask(taskId);
  redirect(`/tarefas/${taskId}?status=${action}`);
}

export type TaskManagementView = "task" | "post" | "capture";

export async function manageTask(
  taskId: string,
  version: number,
  action: "cancel" | "delete",
  view: TaskManagementView,
  _previous: { error: string },
  values: FormData,
) {
  const { supabase, membership } = await requireHubOwner();
  if (!isTaskId(taskId)) notFound();
  if (action !== "cancel" && action !== "delete") return { error: "Ação inválida." };
  const reason = values.get("reason");
  if (typeof reason !== "string" || !reason.trim() || reason.length > 500) return { error: "Informe um motivo de até 500 caracteres." };
  if (action === "delete" && values.get("confirm") !== "yes") return { error: "Confirme a exclusão para continuar." };
  const params = { p_org: membership.organization_id, p_task: taskId, p_version: version, p_reason: reason };
  const { error } = action === "delete" ? await supabase.rpc("hub_delete_task", params) :
    await supabase.rpc("hub_change_task", { ...params, p_action: "cancel" });
  if (error) return { error: taskError(error) };
  refreshTask(taskId);
  if (action === "delete") redirect("/historico?estado=excluidas&status=excluida");
  const detail = view === "post" ? `/marketing/${taskId}` :
    view === "capture" ? `/marketing/captacoes/${taskId}` : `/tarefas/${taskId}`;
  redirect(`${detail}?status=cancel`);
}

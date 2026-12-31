"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireHubMembership } from "../../lib/hub/membership";
import { taskResourceUrl } from "../../lib/hub/task-card";
import { isTaskId, parseTaskDate } from "../../lib/hub/tasks";

type Action = "setup" | "submit" | "approve" | "request_changes" | "publish" | "block" | "unblock";

const messages: Record<string, string> = {
  hub_review_setup: "Escolha um revisor diferente de quem produz e um prazo entre produção e publicação.",
  hub_review_phase: "A etapa mudou. Atualize a página para ver a próxima ação.",
  hub_workflow_note: "Informe uma justificativa de até 500 caracteres.",
  hub_review_drive: "Use um link do Google Drive ou do Google Docs.",
  hub_review_url: "Informe o link HTTPS da publicação.",
};

export async function changeWorkflow(id: string, version: number, action: Action, today: boolean, _state: { error: string }, form: FormData) {
  const { supabase, membership } = await requireHubMembership();
  if (!isTaskId(id)) notFound();
  const note = form.get("note");
  if (typeof note === "string" && note.length > 500) return { error: messages.hub_workflow_note };
  const data: Record<string, string | null> = { note: typeof note === "string" ? note.trim() : null };
  if (action === "setup") {
    const reviewer = form.get("reviewer"), publisher = form.get("publisher"), local = form.get("due");
    const due = typeof local === "string" ? parseTaskDate(local) : null;
    if (!isTaskId(reviewer) || !isTaskId(publisher) || !due) return { error: messages.hub_review_setup };
    Object.assign(data, { reviewer, publisher, due });
  }
  if (action === "submit" || action === "publish") {
    const raw = form.get("url");
    const link = typeof raw === "string" ? taskResourceUrl(raw.trim()) : null;
    if (!link?.startsWith("https://")) return { error: messages[action === "submit" ? "hub_review_drive" : "hub_review_url"] };
    data.url = link;
  }
  const { error } = await supabase.rpc("hub_change_workflow", {
    p_org: membership.organization_id, p_task: id, p_version: version, p_action: action, p_data: data,
  });
  if (error) {
    if (error.code === "42501") return { error: "Esta ação é reservada à pessoa designada para a etapa." };
    if (error.code === "40001") return { error: "A demanda foi atualizada. Recarregue e tente novamente." };
    return { error: messages[error.message] ?? "Não foi possível atualizar a demanda." };
  }
  for (const path of ["/hoje", "/gargalos", "/dashboard", "/marketing", "/relatorios", "/historico", "/notificacoes",
    `/tarefas/${id}`, `/marketing/${id}`]) revalidatePath(path);
  redirect(today ? "/hoje?status=atualizado" : `/tarefas/${id}?fluxo=${action}`);
}

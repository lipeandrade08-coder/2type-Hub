"use server";

import { revalidatePath } from "next/cache";
import { redirect, notFound } from "next/navigation";
import { isMarketingFormat } from "../../lib/hub/marketing";
import { isTaskId, parseTaskDate, requireHubOwner } from "../../lib/hub/tasks";

type FormResult = { error: string };

function errorMessage(error: { code: string; message: string }) {
  if (error.code === "40001") return "A publicação mudou. Atualize a página antes de continuar.";
  if (error.message === "hub_production_after_publish") return "O prazo de produção precisa ser igual ou anterior à publicação.";
  if (error.message === "hub_production_open") return "Conclua a tarefa de produção antes de registrar a publicação.";
  if (error.message === "hub_client") return "Selecione um cliente da sua equipe.";
  if (error.message === "hub_assignee") return "Selecione um responsável ativo.";
  return "Não foi possível salvar a publicação. Confira os dados e tente novamente.";
}

export async function saveMarketingClient(id: string | null, _previous: FormResult, form: FormData): Promise<FormResult> {
  const { supabase, membership } = await requireHubOwner();
  const name = form.get("name");
  const plan = form.get("plan");
  if (typeof name !== "string" || !name.trim() || name.trim().length > 120 || typeof plan !== "string" || plan.length > 1000) {
    return { error: "Informe um nome válido e revise o tamanho da descrição do plano." };
  }
  if (id !== null && !isTaskId(id)) notFound();
  const fields = { name: name.trim(), plan: plan.trim() };
  const result = id === null ?
    await supabase.from("hub_marketing_clients").insert({ ...fields, organization_id: membership.organization_id }).select("id").single() :
    await supabase.from("hub_marketing_clients").update(fields).eq("id", id)
      .eq("organization_id", membership.organization_id).select("id").maybeSingle();
  if (result.error?.code === "23505") return { error: "Já existe um cliente com esse nome." };
  if (result.error || !result.data) return { error: "Não foi possível salvar o cliente." };
  revalidatePath("/marketing");
  redirect(`/marketing?cliente=${result.data.id}&status=cliente`);
}

export async function savePost(id: string, version: number | null, _previous: FormResult, form: FormData): Promise<FormResult> {
  const { supabase, membership } = await requireHubOwner();
  if (!isTaskId(id)) notFound();
  const client = form.get("client");
  const format = form.get("format");
  const time = form.get("publish_at");
  const publishAt = typeof time === "string" ? parseTaskDate(time) : null;
  if (!isTaskId(client) || !isMarketingFormat(format) || !publishAt) {
    return { error: "Selecione um cliente, um formato e a data de publicação." };
  }
  let creation = {};
  if (version === null) {
    const title = form.get("title");
    const brief = form.get("brief");
    const user = form.get("assignee");
    const due = form.get("production_due");
    const dueAt = typeof due === "string" && due ? parseTaskDate(due) : publishAt;
    if (typeof title !== "string" || !title.trim() || title.trim().length > 160 ||
        typeof brief !== "string" || brief.length > 4000 || !isTaskId(user) || !dueAt) {
      return { error: "Informe um título, um responsável e um prazo de produção válido." };
    }
    creation = { p_title: title, p_brief: brief, p_assignee: user, p_due: dueAt };
  }
  const { error } = await supabase.rpc("hub_change_marketing_post", {
    p_org: membership.organization_id, p_task: id, p_version: version, p_action: version === null ? "create" : "schedule",
    p_client: client, p_format: format, p_publish_at: publishAt, ...creation,
  });
  if (error) return { error: errorMessage(error) };
  revalidatePath("/marketing");
  revalidatePath("/relatorios");
  revalidatePath("/dashboard");
  revalidatePath("/notificacoes");
  redirect(`/marketing/${id}?status=${version === null ? "agendado" : "atualizado"}`);
}

export async function publishPost(id: string, version: number): Promise<FormResult> {
  const { supabase, membership } = await requireHubOwner();
  if (!isTaskId(id)) notFound();
  const { error } = await supabase.rpc("hub_change_marketing_post", {
    p_org: membership.organization_id, p_task: id, p_version: version, p_action: "publish",
  });
  if (error) return { error: errorMessage(error) };
  revalidatePath("/marketing");
  revalidatePath("/relatorios");
  redirect(`/marketing/${id}?status=publicado`);
}

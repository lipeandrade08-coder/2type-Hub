"use server";

import { revalidatePath } from "next/cache";
import { redirect, notFound } from "next/navigation";
import { requireHubOwner, isTaskId } from "../../lib/hub/tasks";
import { isMarketingFormat } from "../../lib/hub/marketing";

type Result = { error: string };

export async function saveMarketingRule(client: string, rule: string | null, _previous: Result, form: FormData): Promise<Result> {
  const { supabase, membership } = await requireHubOwner();
  if (!isTaskId(client) || (rule !== null && !isTaskId(rule))) notFound();
  const title = form.get("title");
  const format = form.get("format");
  const weekdays = [...new Set(form.getAll("weekday").map(Number))].sort((a, b) => a - b);
  const time = form.get("time");
  const lead = Number(form.get("lead"));
  const assignee = form.get("assignee");
  if (typeof title !== "string" || !title.trim() || title.trim().length > 160 || !isMarketingFormat(format) ||
      weekdays.length === 0 || weekdays.some((day) => !Number.isInteger(day) || day < 1 || day > 7) ||
      typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      !Number.isInteger(lead) || lead < 0 || lead > 30 || !isTaskId(assignee)) {
    return { error: "Confira conteúdo, dias, horário, responsável e antecedência." };
  }
  const data = { title: title.trim(), format, weekdays, local_time: time, lead_days: lead, assignee_id: assignee, active: form.has("active") };
  const response = rule === null ?
    await supabase.from("hub_marketing_rules").insert({ ...data, organization_id: membership.organization_id, client_id: client }).select("id").single() :
    await supabase.from("hub_marketing_rules").update(data).eq("id", rule).eq("client_id", client)
      .eq("organization_id", membership.organization_id).select("id").maybeSingle();
  if (response.error || !response.data) return { error: "Não foi possível salvar o horário do plano." };
  const path = `/marketing/clientes/${client}/plano`;
  revalidatePath(path);
  redirect(path + "?salvo=1");
}

export async function generateMarketingMonth(client: string, month: string): Promise<Result> {
  const { supabase, membership } = await requireHubOwner();
  if (!isTaskId(client) || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) notFound();
  const { data, error } = await supabase.rpc("hub_marketing_month", {
    p_org: membership.organization_id, p_client: client, p_month: `${month}-01`, p_confirm: true,
  });
  if (error) return { error: "Não foi possível gerar o mês. Atualize a prévia e tente novamente." };
  const created = (data as { outcome: string }[] | null)?.filter((row) => row.outcome === "created").length ?? 0;
  revalidatePath("/marketing");
  revalidatePath("/dashboard");
  revalidatePath("/relatorios");
  revalidatePath("/notificacoes");
  const path = `/marketing/clientes/${client}/plano`;
  revalidatePath(path);
  redirect(`${path}?mes=${month}&geradas=${created}`);
}

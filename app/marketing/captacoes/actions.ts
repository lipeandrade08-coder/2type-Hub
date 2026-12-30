"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { taskResourceUrl } from "../../../lib/hub/task-card";
import { isTaskId, parseTaskDate, requireHubOwner } from "../../../lib/hub/tasks";

export async function saveCapture(id: string, version: number | null, taskVersion: number | null,
  _result: { error: string }, values: FormData) {
  const { supabase, membership } = await requireHubOwner();
  if (!isTaskId(id)) notFound();
  const title = values.get("title"), brief = values.get("brief"), client = values.get("client");
  const assignee = values.get("assignee"), sector = values.get("sector");
  const location = values.get("location"), reason = values.get("reason"), meeting = values.get("meeting");
  const startInput = values.get("start"), endInput = values.get("end");
  const start = typeof startInput === "string" ? parseTaskDate(startInput) : null;
  const end = typeof endInput === "string" ? parseTaskDate(endInput) : null;
  const duration = start && end ? Date.parse(end) - Date.parse(start) : 0;
  if (typeof title !== "string" || !title.trim() || title.trim().length > 160 ||
      typeof brief !== "string" || brief.length > 4000 || !isTaskId(client) || !isTaskId(assignee) ||
      (sector !== "" && !isTaskId(sector)) || typeof location !== "string" || location.length > 240 ||
      duration <= 0 || duration > 86_400_000 || (typeof reason === "string" && reason.length > 500)) {
    return { error: "Confira o cliente, o responsável, o setor e os horários. A captação deve durar até 24 horas." };
  }
  const link = typeof meeting === "string" && meeting.trim() ? taskResourceUrl(meeting.trim()) : null;
  if (meeting && !link) return { error: "Informe um link HTTP ou HTTPS válido." };
  const { error } = await supabase.rpc("hub_save_capture", {
    p_org: membership.organization_id, p_task: id, p_version: version, p_task_version: taskVersion, p_client: client,
    p_assignee: assignee, p_sector: sector || null, p_title: title, p_brief: brief, p_start: start, p_end: end,
    p_location: location, p_url: link, p_reason: typeof reason === "string" ? reason : null,
  });
  if (error?.code === "40001") return { error: "A captação mudou. Atualize a página e tente novamente." };
  if (error?.message === "hub_edit_reason") return { error: "Informe o motivo da mudança de horário ou responsável." };
  if (error?.message === "hub_invalid_sector") return { error: "Escolha um setor vinculado ao responsável." };
  if (error) return { error: "Não foi possível salvar a captação. Confira os dados e tente novamente." };
  revalidatePath("/marketing");
  revalidatePath("/dashboard");
  revalidatePath("/notificacoes");
  revalidatePath("/relatorios");
  revalidatePath(`/tarefas/${id}`);
  revalidatePath(`/marketing/captacoes/${id}`);
  redirect(`/marketing/captacoes/${id}?salvo=1`);
}

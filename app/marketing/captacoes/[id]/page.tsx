import { CalendarPlus, MapPin } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { captureSelect, type Capture } from "../../../../lib/hub/captures";
import type { MarketingClient } from "../../../../lib/hub/marketing";
import { marketingDay } from "../../../../lib/hub/marketing-dates";
import { requireHubMembership } from "../../../../lib/hub/membership";
import type { DirectoryMember } from "../../../../lib/hub/reports";
import { taskResourceUrl } from "../../../../lib/hub/task-card";
import { isTaskId, taskDate, toTaskDateInput } from "../../../../lib/hub/tasks";
import { Workspace } from "../../../components/workspace";
import { TaskManagement } from "../../../tarefas/task-forms";
import { CaptureForm } from "../form";

export default async function CaptureDetails({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ salvo?: string; status?: string }>;
}) {
  const [{ id }, { salvo, status }, { supabase, membership }] = await Promise.all([params, searchParams, requireHubMembership()]);
  if (!isTaskId(id)) notFound();
  const owner = membership.role === "owner";
  const [result, clients, people] = await Promise.all([
    supabase.from("hub_captures").select(captureSelect).eq("organization_id", membership.organization_id)
      .eq("task_id", id).maybeSingle().overrideTypes<Capture, { merge: false }>(),
    owner ? supabase.from("hub_marketing_clients").select("id,name,plan").eq("organization_id", membership.organization_id).order("name").returns<MarketingClient[]>() : null,
    owner ? supabase.rpc("hub_team_sectors", { p_org: membership.organization_id }) : null,
  ]);
  if (result.error) throw new Error("Não foi possível carregar a captação.");
  const capture = result.data;
  if (!capture) notFound();
  const url = capture.meeting_url && taskResourceUrl(capture.meeting_url);
  const month = marketingDay(capture.starts_at).slice(0, 7);
  return <Workspace page="marketing" name={membership.display_name} owner={owner}>
    <Link className="task-back" href={`/marketing?mes=${month}#captacoes`}>Voltar à agenda</Link>
    <header className="workspace-hero">
      <div><h1>{capture.task.title}</h1><p>Captação · {capture.client.name}{capture.task.state === "canceled" && " · Cancelada"}</p></div>
      {capture.task.state !== "canceled" && <a className="primary-link" href={`/marketing/captacoes/${id}/calendario`}>
        <CalendarPlus size={19} aria-hidden="true" /> Adicionar à minha agenda
      </a>}
    </header>
    {status === "cancel" && <p className="notice" role="status">Captação cancelada.</p>}
    {salvo && <p className="notice" role="status">Captação salva.</p>}
    <section className="demand-panel task-content capture-summary">
      <h2>Horário e local</h2>
      <p>De <time dateTime={capture.starts_at}>{taskDate.format(new Date(capture.starts_at))}</time> até <time dateTime={capture.ends_at}>{taskDate.format(new Date(capture.ends_at))}</time> (Brasília)</p>
      {capture.location && <p>{capture.location}</p>}
      {url && <a className="task-open" href={url} target="_blank" rel="noopener noreferrer"><MapPin size={16} aria-hidden="true" /> Abrir mapa ou reunião</a>}
      {capture.task.brief && <p className="task-brief">{capture.task.brief}</p>}
      <Link className="task-open" href={`/tarefas/${id}`}>Abrir demanda de captação</Link>
    </section>
    {owner && capture.task.state === "open" && <section className="demand-panel task-content capture-summary">
      <h2>Editar captação</h2>
      {clients?.error || people?.error ? <p role="alert">Não foi possível carregar o formulário.</p> :
        <CaptureForm key={`${capture.version}:${capture.task.version}`} id={id} versions={{ capture: capture.version, task: capture.task.version }}
          clients={clients?.data ?? []} people={((people?.data ?? []) as DirectoryMember[]).filter((person) => person.is_active)}
          initial={{ title: capture.task.title, brief: capture.task.brief, client: capture.client_id, assignee: capture.task.assignee_id, sector: capture.task.work_department_id ?? "",
            location: capture.location, meeting: capture.meeting_url ?? "", start: toTaskDateInput(capture.starts_at), end: toTaskDateInput(capture.ends_at) }} />}
    </section>}
    {owner && <TaskManagement id={id} version={capture.task.version} canCancel={capture.task.state === "open"} view="capture" />}
  </Workspace>;
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirstAccessStatus } from "../../lib/hub/first-access";
import { requireHubIdentity, requireHubMembership } from "../../lib/hub/membership";
import { marketingDay } from "../../lib/hub/marketing-dates";
import { taskDate } from "../../lib/hub/tasks";
import { phaseLabels, type TodayOverview, type WorkItem } from "../../lib/hub/workflow";
import { Workspace } from "../components/workspace";
import { TaskAction } from "../tarefas/task-forms";
import { WorkflowForm } from "../tarefas/workflow-form";

function WorkCard({ item, now }: { item: WorkItem; now: number }) {
  const making = item.phase === "production" || item.phase === "changes";
  const detail = `/tarefas/${item.id}`;
  return <li className="task">
    <div className="today-card">
      <h3><Link className="task-open" href={detail}>{item.title}</Link></h3>
      <p>{phaseLabels[item.phase]} · <time dateTime={item.due_at}>{taskDate.format(new Date(item.due_at))}</time>
        {Date.parse(item.due_at) < now && <> · <span className="task-overdue">Em atraso</span></>}
      </p>
      {item.blocked_reason && <p className="notice">Bloqueio · {item.blocked_reason}</p>}
      <div className="today-actions">
        {making && !item.started_at && !item.blocked_reason && <TaskAction id={item.id} version={item.version} kind="start" label="Iniciar tarefa" className="quiet" />}
        {making && item.tracked && <details><summary>Enviar para revisão</summary>
          <WorkflowForm key={item.version} id={item.id} version={item.version} kind="submit" today /></details>}
        {item.phase === "review" && <Link className="task-open" href={detail + "#revisao"}>Revisar versão</Link>}
        {item.phase === "approved" && <Link className="task-open" href={detail + "#revisao"}>Registrar publicação</Link>}
        {item.blocked_reason ? <WorkflowForm key={item.version} id={item.id} version={item.version} kind="unblock" today /> :
          <details><summary>Sinalizar bloqueio</summary><WorkflowForm key={item.version} id={item.id} version={item.version} kind="block" today /></details>}
      </div>
    </div>
  </li>;
}

export default async function Today({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const firstAccessCheck = requireHubIdentity().then(({ supabase, userId }) => getFirstAccessStatus(supabase, userId));
  const [{ supabase, membership }, params, firstAccess] = await Promise.all([requireHubMembership(), searchParams, firstAccessCheck]);
  if (!firstAccess.seen && !firstAccess.error) redirect("/primeiro-acesso");
  const { data, error } = await supabase.rpc("hub_work_overview", { p_org: membership.organization_id });
  const result = data as TodayOverview | null;
  const now = new Date().getTime();
  const urgent = (item: WorkItem) => marketingDay(item.due_at) <= (result?.day ?? "") || item.phase !== "production" || Boolean(item.blocked_reason);
  const priority = result?.items.filter(urgent) ?? [];
  const later = result?.items.filter((item) => !urgent(item)) ?? [];
  return <Workspace page="today" name={membership.display_name} owner={membership.role === "owner"}>
    <header className="workspace-hero"><div><h1>Hoje</h1><p>Próximas ações e compromissos no horário de Brasília.</p></div>
      <nav className="demand-switch" aria-label="Acompanhamento">
        <Link href="/dashboard?visao=minhas">Minhas demandas</Link>
        {membership.role === "owner" && <Link href="/gargalos">Gargalos</Link>}
      </nav></header>
    {params.status === "atualizado" && <p className="notice" role="status">Demanda atualizada.</p>}
    {params.status === "senha-salva" && <p className="notice" role="status">Senha alterada.</p>}
    {error || !result ? <p role="alert" className="notice">Não foi possível carregar sua fila.</p> : <>
      <section className="demand-panel workflow-panel">
        <div className="demand-panel-header"><h2>Demandas que precisam de ação</h2></div>
        {priority.length ? <ul className="tasks">{priority.map((item) => <WorkCard key={item.id} item={item} now={now} />)}</ul> :
          <p className="task">Nenhuma ação prioritária para hoje.</p>}
      </section>
      <section className="demand-panel workflow-panel">
        <div className="demand-panel-header"><h2>Captações de hoje</h2></div>
        {result.captures.length ? <ul className="tasks">{result.captures.map((capture) => <li className="task" key={capture.task_id}>
          <div><Link className="task-open" href={`/marketing/captacoes/${capture.task_id}`}>{capture.title}</Link>
            <p>{capture.client}{capture.location && ` · ${capture.location}`}</p>
            <time dateTime={capture.starts_at}>{taskDate.format(new Date(capture.starts_at))}</time>{" – "}
            <time dateTime={capture.ends_at}>{taskDate.format(new Date(capture.ends_at))}</time></div>
        </li>)}</ul> : <p className="task">Nenhuma captação hoje.</p>}
      </section>
      {later.length > 0 && <details className="demand-panel task-content workflow-panel"><summary>Próximas demandas ({later.length})</summary>
        <ul className="tasks">{later.map((item) => <WorkCard key={item.id} item={item} now={now} />)}</ul>
      </details>}
      {result.total > result.items.length && <p className="notice">Mostrando {result.items.length} de {result.total} ações, em ordem de prazo.</p>}
    </>}
  </Workspace>;
}

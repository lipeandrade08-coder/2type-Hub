import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHubMembership } from "../../../lib/hub/membership";
import { isTaskId, taskDate, toTaskDateInput, type Assignee } from "../../../lib/hub/tasks";
import { Workspace } from "../../components/workspace";
import { TaskAction, TaskForm } from "../task-forms";

export const dynamic = "force-dynamic";

const stateLabels: Record<string, string> = { open: "Em aberto", done: "Concluída", canceled: "Cancelada" };
const success: Record<string, string> = {
  start: "Tarefa iniciada.",
  create: "Tarefa criada. O responsável recebeu um aviso no Hub.",
  edit: "Alterações salvas.", remind: "Lembrete enviado no Hub.",
  complete: "Tarefa concluída.", cancel: "Tarefa cancelada.",
};
const eventNames: Record<string, string> = {
  start: "Iniciou a tarefa", create: "Criou a tarefa", edit: "Editou a tarefa", remind: "Enviou um lembrete",
  complete: "Concluiu a tarefa", cancel: "Cancelou a tarefa",
};

export default async function TaskDetail({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ id }, { status }, { supabase, membership, userId }] = await Promise.all([
    params, searchParams, requireHubMembership(),
  ]);
  if (!isTaskId(id)) notFound();
  const owner = membership.role === "owner";
  const [taskResult, roster, history, marketing] = await Promise.all([
    supabase.from("hub_tasks").select("id,title,brief,assignee_id,due_at,state,stage,version,started_at")
      .eq("organization_id", membership.organization_id).eq("id", id).maybeSingle(),
    owner ? supabase.rpc("hub_active_assignees", { p_org: membership.organization_id }) : null,
    owner ? supabase.from("hub_task_events").select("id,actor_id,action,reason,created_at")
      .eq("task_id", id).eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(25) : null,
    supabase.from("hub_marketing_posts").select("publish_at").eq("task_id", id)
      .eq("organization_id", membership.organization_id).maybeSingle(),
  ]);
  if (taskResult.error) throw new Error("Não foi possível carregar a tarefa.");
  const task = taskResult.data;
  if (!task) notFound();
  const people: Assignee[] = roster?.data ?? [];
  const names = new Map(people.map((person) => [person.user_id, person.display_name]));
  const open = task.state === "open";
  const canStart = open && task.assignee_id === userId && !task.started_at;
  const canComplete = open && task.stage === "production" && (owner || task.assignee_id === userId);

  return (
    <Workspace page="dashboard" name={membership.display_name} owner={owner}>
      <Link href="/dashboard" className="task-back">Voltar ao painel</Link>
      <header className="workspace-hero">
        <div><h1>{task.title}</h1><p>{open && task.started_at ? "Em andamento" : stateLabels[task.state]} · Prazo {taskDate.format(new Date(task.due_at))}
          {owner && names.has(task.assignee_id) ? ` · ${names.get(task.assignee_id)}` : ""}</p></div>
      </header>
      {marketing.data && <p className="notice">
        <Link className="task-open" href={`/marketing/${id}`}>Ver na agenda de Marketing</Link>
        { ` · Publicação agendada para ${taskDate.format(new Date(marketing.data.publish_at))}` }
      </p>}
      {status && Object.hasOwn(success, status) && <p role="status" className="notice">{success[status]}</p>}
      <div className="demand-panel task-content">
        {owner && open ?
          roster?.error ? <p className="notice" role="alert">Não foi possível carregar a lista de responsáveis.</p> :
            <TaskForm key={task.version} id={id} version={task.version} assignees={people}
              initial={{ title: task.title, brief: task.brief, assignee: task.assignee_id, due: toTaskDateInput(task.due_at) }} /> :
          <div><h2>Descrição</h2><p className="task-brief">{task.brief || "Sem descrição."}</p></div>}
        {(canStart || canComplete || (owner && open)) && <div className="task-operations">
          {canStart && <TaskAction id={id} version={task.version} kind="start" label="Iniciar tarefa" />}
          {canComplete && <TaskAction id={id} version={task.version} kind="complete" label="Marcar como concluída" className="quiet" />}
          {owner && open && <TaskAction id={id} version={task.version} kind="remind" label="Avisar responsável" className="quiet" />}
          {owner && open && <details className="task-cancel"><summary>Cancelar tarefa</summary>
            <TaskAction id={id} version={task.version} kind="cancel" label="Confirmar cancelamento" className="quiet" />
          </details>}
        </div>}
      </div>
      {owner && <section className="demand-panel task-content task-history">
        <h2>Histórico</h2>
        {history?.error ? <p role="alert">Não foi possível carregar o histórico.</p> : !history?.data?.length ? <p>Nenhuma atividade registrada.</p> :
          <ul className="tasks">
            {history.data.map((event) => <li className="task" key={event.id}>
              <div><strong>{eventNames[event.action]}</strong><p>{names.get(event.actor_id) ?? "Integrante"}{event.reason ? ` · ${event.reason}` : ""}</p></div>
              <time dateTime={event.created_at}>{taskDate.format(new Date(event.created_at))}</time>
            </li>)}
          </ul>}
      </section>}
    </Workspace>
  );
}

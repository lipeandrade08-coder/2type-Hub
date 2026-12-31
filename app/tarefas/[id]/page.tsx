import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHubMembership } from "../../../lib/hub/membership";
import type { DirectoryMember } from "../../../lib/hub/reports";
import type { TaskCardDetails, TaskResource } from "../../../lib/hub/task-card";
import type { ReviewFlow } from "../../../lib/hub/workflow";
import { isTaskId, taskDate, toTaskDateInput } from "../../../lib/hub/tasks";
import { ResourceLinks } from "../../components/demand-card";
import { Workspace } from "../../components/workspace";
import { TaskAction, TaskForm, TaskManagement } from "../task-forms";

import { WorkflowForm } from "../workflow-form";
import { WorkflowPanel } from "../workflow-panel";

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
  block: "Sinalizou um bloqueio", unblock: "Removeu o bloqueio", flow_setup: "Configurou o fluxo de revisão",
  submit: "Enviou para revisão", request_changes: "Pediu ajustes", approve: "Aprovou a versão", publish: "Registrou a publicação",
};

export default async function TaskDetail({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; fluxo?: string }>;
}) {
  const [{ id }, { status, fluxo }, { supabase, membership, userId }] = await Promise.all([
    params, searchParams, requireHubMembership(),
  ]);
  if (!isTaskId(id)) notFound();
  const owner = membership.role === "owner";
  const [taskResult, roster, history, marketing, capture, review] = await Promise.all([
    supabase.from("hub_tasks").select("id,title,brief,assignee_id,due_at,state,stage,version,started_at,blocked_reason,work_department_id,resource_links,sector:hub_departments!hub_tasks_work_department_fkey(name)")
      .eq("organization_id", membership.organization_id).eq("id", id).maybeSingle()
      .overrideTypes<{ sector: TaskCardDetails["sector"] }>(),
    owner ? supabase.rpc("hub_team_sectors", { p_org: membership.organization_id }) : null,
    owner ? supabase.from("hub_task_events").select("id,actor_id,action,reason,created_at")
      .eq("task_id", id).eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(25) : null,
    supabase.from("hub_marketing_posts").select("publish_at,published_at").eq("task_id", id)
      .eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.from("hub_captures").select("starts_at").eq("task_id", id)
      .eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.rpc("hub_read_review", { p_org: membership.organization_id, p_task: id }),
  ]);
  if (taskResult.error) throw new Error("Não foi possível carregar a tarefa.");
  const task = taskResult.data;
  if (!task) notFound();
  const people = (roster?.data ?? []) as DirectoryMember[];
  const sector = task.sector;
  const links = task.resource_links as TaskResource[];
  const names = new Map(people.map((person) => [person.user_id, person.display_name]));
  const flow = review.data as ReviewFlow | null;
  const activePeople = people.filter((person) => person.is_active);
  const open = task.state === "open";
  const making = !flow || flow.phase === "production" || flow.phase === "changes";
  const responsible = flow?.phase === "review" ? flow.reviewer_id : flow?.phase === "approved" ? flow.publisher_id : task.assignee_id;
  const canBlock = !review.error && (open || flow?.phase === "approved" && task.state === "done") && (owner || userId === responsible);
  const canConfigure = owner && !review.error && marketing.data && !marketing.data.published_at &&
    (open || flow?.phase === "approved" && task.state === "done");
  const canStart = open && making && task.assignee_id === userId && !task.started_at;
  const canComplete = open && !flow && !review.error && task.stage === "production" && (owner || task.assignee_id === userId);

  return (
    <Workspace page="dashboard" name={membership.display_name} owner={owner}>
      <Link href="/dashboard" className="task-back">Voltar ao painel</Link>
      <header className="workspace-hero">
        <div><h1>{task.title}</h1><p>{open && task.started_at ? "Em andamento" : stateLabels[task.state]} · Prazo {taskDate.format(new Date(task.due_at))}
          {sector && ` · ${sector.name}`}{owner && names.has(task.assignee_id) ? ` · ${names.get(task.assignee_id)}` : ""}</p></div>
      </header>
      {marketing.data && <p className="notice">
        <Link className="task-open" href={`/marketing/${id}`}>Ver na agenda de Marketing</Link>
        { ` · Publicação agendada para ${taskDate.format(new Date(marketing.data.publish_at))}` }
      </p>}
      {capture.data && <p className="notice">
        <Link className="task-open" href={`/marketing/captacoes/${id}`}>Ver horário e local da captação</Link>
        { ` · ${taskDate.format(new Date(capture.data.starts_at))}` }
      </p>}
      {status && Object.hasOwn(success, status) && <p role="status" className="notice">{success[status]}</p>}
      {fluxo && <p role="status" className="notice">Etapa atualizada.</p>}
      {task.blocked_reason && <p className="notice" role="status">Bloqueio · {task.blocked_reason}</p>}
      {review.error && <p role="alert" className="notice">Não foi possível consultar o fluxo de revisão.</p>}
      {flow && task.state !== "canceled" && <WorkflowPanel id={id} version={task.version} flow={flow} userId={userId}
        canWork={open && task.assignee_id === userId} />}
      {canConfigure && marketing.data && (flow ?
        <details className="demand-panel task-content workflow-panel">
          <summary>Editar responsáveis e prazo de revisão</summary>
          <WorkflowForm key={task.version} id={id} version={task.version} kind="setup"
            settings={{ people: activePeople, producer: task.assignee_id, flow, due: toTaskDateInput(flow.review_due_at) }} />
        </details> :
        <section id="revisao" className="demand-panel task-content workflow-panel">
          <h2>Ativar revisão nesta publicação</h2>
          <WorkflowForm key={task.version} id={id} version={task.version} kind="setup"
            settings={{ people: activePeople, producer: task.assignee_id, flow, due: toTaskDateInput(marketing.data.publish_at) }} />
        </section>)}
      <div className="demand-panel task-content workflow-panel">
        {owner && open ?
          roster?.error ? <p className="notice" role="alert">Não foi possível carregar a lista de responsáveis.</p> :
            <TaskForm key={task.version} id={id} version={task.version} assignees={people.filter((person) => person.is_active)}
              initial={{ title: task.title, brief: task.brief, assignee: task.assignee_id, due: toTaskDateInput(task.due_at), sector: task.work_department_id ?? "", links }} /> :
          <div><h2>Instruções</h2><p className="task-brief">{task.brief || "Sem instruções registradas."}</p><ResourceLinks links={links} /></div>}
        {(canStart || canComplete || canBlock || (owner && open)) && <div className="task-operations">
          {canStart && <TaskAction id={id} version={task.version} kind="start" label="Iniciar tarefa" />}
          {canComplete && <TaskAction id={id} version={task.version} kind="complete" label="Marcar como concluída" className="quiet" />}
          {canBlock && (task.blocked_reason ? <WorkflowForm key={task.version} id={id} version={task.version} kind="unblock" /> :
            <details><summary>Sinalizar bloqueio</summary><WorkflowForm key={task.version} id={id} version={task.version} kind="block" /></details>)}
          {owner && open && <TaskAction id={id} version={task.version} kind="remind" label="Avisar responsável" className="quiet" />}
        </div>}
      </div>
      {owner && <TaskManagement id={id} version={task.version} canCancel={open || Boolean(task.state === "done" && marketing.data && !marketing.data.published_at)} />}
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

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHubMembership } from "../../../lib/hub/membership";
import { isTaskId, taskDate, toTaskDateInput } from "../../../lib/hub/tasks";
import { marketingFormats, type MarketingClient, type MarketingFormat } from "../../../lib/hub/marketing";
import { phaseLabels, type ReviewFlow } from "../../../lib/hub/workflow";
import { Workspace } from "../../components/workspace";
import { TaskManagement } from "../../tarefas/task-forms";
import { PostForm, PublishForm } from "../forms";

export const dynamic = "force-dynamic";
type PostDetail = {
  client_id: string; format: MarketingFormat; publish_at: string; published_at: string | null; version: number;
  hub_tasks: { title: string; state: string; due_at: string; version: number }; hub_marketing_clients: { name: string };
};
const saved: Record<string, string> = { agendado: "Conteúdo agendado e produção atribuída.", atualizado: "Agendamento atualizado.", publicado: "Publicação registrada.", cancel: "Demanda cancelada." };

export default async function MarketingPost({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ id }, { status }, { supabase, membership }] = await Promise.all([params, searchParams, requireHubMembership()]);
  if (!isTaskId(id)) notFound();
  const owner = membership.role === "owner";
  const [result, clients, review] = await Promise.all([
    supabase.from("hub_marketing_posts")
      .select("client_id,format,publish_at,published_at,version,hub_tasks!inner(title,state,due_at,version),hub_marketing_clients!inner(name)")
      .eq("organization_id", membership.organization_id).eq("task_id", id).maybeSingle().returns<PostDetail>(),
    owner ? supabase.from("hub_marketing_clients").select("id,name,plan").eq("organization_id", membership.organization_id).order("name").returns<MarketingClient[]>() : null,
    supabase.rpc("hub_read_review", { p_org: membership.organization_id, p_task: id }),
  ]);
  if (result.error) throw new Error("Não foi possível carregar a publicação.");
  const post = result.data;
  if (!post) notFound();
  const flow = review.data as ReviewFlow | null;
  const canceled = post.hub_tasks.state === "canceled";
  const canEdit = owner && !canceled && !post.published_at;
  const month = toTaskDateInput(post.publish_at).slice(0, 7);

  return (
    <Workspace page="marketing" name={membership.display_name} owner={owner}>
      <Link href={`/marketing?mes=${month}`} className="task-back">Voltar à agenda</Link>
      <header className="workspace-hero">
        <div><h1>{post.hub_tasks.title}</h1><p>{post.hub_marketing_clients.name} · {marketingFormats[post.format]}</p></div>
      </header>
      {status && Object.hasOwn(saved, status) && <p className="notice" role="status">{saved[status]}</p>}
      <div className="demand-panel task-content">
        <dl className="schedule-summary">
          <div><dt>Publicação agendada</dt><dd>{taskDate.format(new Date(post.publish_at))}</dd></div>
          <div><dt>Prazo de produção</dt><dd>{taskDate.format(new Date(post.hub_tasks.due_at))}</dd></div>
          <div><dt>Situação</dt><dd>{canceled ? "Cancelado" : post.published_at ?
            `Publicado em ${taskDate.format(new Date(post.published_at))}` :
            flow ? phaseLabels[flow.phase] : post.hub_tasks.state === "done" ? "Produção concluída" : "Agendado"}</dd></div>
        </dl>
        <Link className="task-open" href={`/tarefas/${id}`}>Abrir tarefa de produção</Link>
        {(flow || canEdit && post.hub_tasks.state === "open") && <p><Link className="task-open" href={`/tarefas/${id}#revisao`}>
          {flow ? "Ver revisão e publicação" : "Ativar revisão nesta publicação"}
        </Link></p>}
        {canEdit && <div className="task-operations marketing-operations">
          {clients?.error ? <p role="alert">Não foi possível carregar os clientes.</p> :
            <PostForm key={post.version} id={id} version={post.version} clients={clients?.data ?? []}
              initial={{ client: post.client_id, format: post.format, date: toTaskDateInput(post.publish_at) }} />}
          {post.hub_tasks.state === "done" && !flow && !review.error && <PublishForm id={id} version={post.version} />}
        </div>}
      </div>
      {owner && <TaskManagement id={id} version={post.hub_tasks.version} canCancel={canEdit} view="post" />}
    </Workspace>
  );
}

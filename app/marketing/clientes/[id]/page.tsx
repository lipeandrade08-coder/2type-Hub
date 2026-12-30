import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHubMembership } from "../../../../lib/hub/membership";
import { isTaskId, taskDate } from "../../../../lib/hub/tasks";
import { marketingFormats, type MarketingClient, type MarketingFormat } from "../../../../lib/hub/marketing";
import { Workspace } from "../../../components/workspace";

export const dynamic = "force-dynamic";
type ClientPost = {
  task_id: string; format: MarketingFormat; publish_at: string; published_at: string | null;
  hub_tasks: { title: string; state: string; closed_at: string | null };
};
const pageSize = 30;

export default async function ClientHistory({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ pagina?: string }>;
}) {
  const [{ id }, { pagina }, { supabase, membership }] = await Promise.all([params, searchParams, requireHubMembership()]);
  if (!isTaskId(id)) notFound();
  const owner = membership.role === "owner";
  const page = pagina && /^\d{1,5}$/.test(pagina) ? Math.max(1, Number(pagina)) : 1;
  const start = (page - 1) * pageSize;
  const [client, activity] = await Promise.all([
    supabase.from("hub_marketing_clients").select("id,name,plan").eq("organization_id", membership.organization_id).eq("id", id)
      .maybeSingle().returns<MarketingClient>(),
    supabase.from("hub_marketing_posts").select("task_id,format,publish_at,published_at,hub_tasks!inner(title,state,closed_at)")
      .eq("organization_id", membership.organization_id).eq("client_id", id)
      .order("publish_at", { ascending: false }).order("task_id").range(start, start + pageSize).returns<ClientPost[]>(),
  ]);
  if (client.error) throw new Error("Não foi possível carregar o cliente.");
  if (!client.data) notFound();
  return <Workspace page="marketing" name={membership.display_name} owner={owner}>
    <Link className="task-back" href={`/marketing?cliente=${id}`}>Voltar à agenda</Link>
    <header className="workspace-hero"><div><h1>{client.data.name}</h1><p>Histórico de conteúdos do cliente.</p></div>
      {owner && <Link className="primary-link" href={`/marketing/clientes/${id}/plano`}>Gerenciar plano</Link>}
    </header>
    {client.data.plan && <section className="demand-panel task-content client-plan">
      <h2>Plano de marketing</h2><p className="task-brief">{client.data.plan}</p>
    </section>}
    <section className="demand-panel">
      <div className="demand-panel-header"><h2>Conteúdos</h2></div>
      {activity.error ? <p className="task" role="alert">Não foi possível carregar o histórico.</p> :
        !activity.data?.length ? <p className="task">Nenhum conteúdo cadastrado para este cliente.</p> :
        <ul className="tasks">{activity.data.slice(0, pageSize).map((post) => <li className="task" key={post.task_id}>
          <div><Link className="task-open" href={`/marketing/${post.task_id}`}>{post.hub_tasks.title}</Link>
            <p>{marketingFormats[post.format]} · {post.hub_tasks.state === "canceled" ? "Cancelado" : post.published_at ?
              "Publicado" : post.hub_tasks.state === "done" ? "Produção concluída" : "Agendado"}</p>
          </div>
          <div><p>Agendado: {taskDate.format(new Date(post.publish_at))}</p>
            {post.hub_tasks.closed_at && <p>{post.hub_tasks.state === "canceled" ? "Cancelado" : "Produção encerrada"}: {taskDate.format(new Date(post.hub_tasks.closed_at))}</p>}
            {post.published_at && <p>Publicado: {taskDate.format(new Date(post.published_at))}</p>}
          </div>
        </li>)}</ul>}
    </section>
    {(page > 1 || (activity.data?.length ?? 0) > pageSize) && <nav className="demand-switch list-pagination" aria-label="Páginas de conteúdos">
      {page > 1 && <Link href={`?pagina=${page - 1}`}>Anterior</Link>}
      {(activity.data?.length ?? 0) > pageSize && <Link href={`?pagina=${page + 1}`}>Próxima</Link>}
    </nav>}
  </Workspace>;
}

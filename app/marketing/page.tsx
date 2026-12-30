import Link from "next/link";
import { CalendarDays, CalendarPlus, Plus } from "lucide-react";
import { captureSelect, type Capture } from "../../lib/hub/captures";
import { requireHubMembership } from "../../lib/hub/membership";
import { isTaskId, taskDate } from "../../lib/hub/tasks";
import { isMarketingFormat, marketingFormats, type MarketingClient, type MarketingFormat } from "../../lib/hub/marketing";
import { marketingDay, marketingMonth } from "../../lib/hub/marketing-dates";
import { Workspace } from "../components/workspace";
import { ClientForm } from "./forms";

export const dynamic = "force-dynamic";
const pageSize = 60;
const localDay = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "America/Sao_Paulo" });
const localTime = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: "America/Sao_Paulo" });
type AgendaItem = {
  task_id: string; format: MarketingFormat; publish_at: string; published_at: string | null;
  hub_tasks: { title: string; state: string }; hub_marketing_clients: { id: string; name: string };
};

export default async function Marketing({ searchParams }: {
  searchParams: Promise<{ mes?: string; cliente?: string; formato?: string; status?: string; pagina?: string; capturas?: string; agendados?: string }>;
}) {
  const [{ supabase, membership }, params] = await Promise.all([requireHubMembership(), searchParams]);
  const owner = membership.role === "owner";
  const month = marketingMonth(params.mes);
  const client = isTaskId(params.cliente) ? params.cliente : undefined;
  const format = isMarketingFormat(params.formato) ? params.formato : undefined;
  const page = params.pagina && /^\d{1,6}$/.test(params.pagina) ? Math.max(1, Number(params.pagina)) : 1;
  const start = (page - 1) * pageSize;
  let query = supabase.from("hub_marketing_posts")
    .select("task_id,format,publish_at,published_at,hub_tasks!inner(title,state),hub_marketing_clients!inner(id,name)")
    .eq("organization_id", membership.organization_id).gte("publish_at", month.start).lt("publish_at", month.end)
    .order("publish_at").order("task_id").range(start, start + pageSize);
  if (client) query = query.eq("client_id", client);
  if (format) query = query.eq("format", format);
  const capturePage = params.capturas && /^\d{1,6}$/.test(params.capturas) ? Math.max(1, Number(params.capturas)) : 1;
  const captureOffset = (capturePage - 1) * pageSize;
  let captureQuery = supabase.from("hub_captures").select(captureSelect).eq("organization_id", membership.organization_id)
    .lt("starts_at", month.end).gt("ends_at", month.start).order("starts_at").order("task_id")
    .range(captureOffset, captureOffset + pageSize);
  if (client) captureQuery = captureQuery.eq("client_id", client);
  const [agenda, clientList, captureAgenda] = await Promise.all([
    query.returns<AgendaItem[]>(),
    supabase.from("hub_marketing_clients").select("id,name,plan").eq("organization_id", membership.organization_id).order("name").returns<MarketingClient[]>(),
    captureQuery.returns<Capture[]>(),
  ]);
  const groups = new Map<string, AgendaItem[]>();
  for (const post of agenda.data?.slice(0, pageSize) ?? []) {
    const key = marketingDay(post.publish_at);
    const group = groups.get(key) ?? [];
    group.push(post);
    groups.set(key, group);
  }
  const selectedClient = clientList.data?.find((item) => item.id === client);
  const href = (selected: string, targetPage = 1, targetCapturePage = 1) => {
    const query = new URLSearchParams({ mes: selected });
    if (client) query.set("cliente", client);
    if (format) query.set("formato", format);
    if (targetPage > 1) query.set("pagina", String(targetPage));
    if (targetCapturePage > 1) query.set("capturas", String(targetCapturePage));
    return `/marketing?${query}`;
  };

  return (
    <Workspace page="marketing" name={membership.display_name} owner={owner}>
      <header className="workspace-hero">
        <div><h1>Marketing</h1><p>Agenda mensal de vídeos, fotos e posts por cliente.</p></div>
        {owner && <Link href={`/marketing/nova?${new URLSearchParams({ mes: month.selected, ...(client ? { cliente: client } : {}) })}`} className="primary-link"><Plus size={19} aria-hidden="true" /> Agendar conteúdo</Link>}
      </header>
      {params.agendados && /^\d{1,2}$/.test(params.agendados) && <p className="notice" role="status">
        {params.agendados} {params.agendados === "1" ? "publicação agendada" : "publicações agendadas"}. A produção foi atribuída ao responsável.
      </p>}
      {params.status === "cliente" && <p className="notice" role="status">Cliente salvo.</p>}
      {owner && <div className="demand-panel task-content marketing-clients">
        <details>
          <summary>Cadastrar cliente de marketing</summary>
          <ClientForm />
        </details>
        {selectedClient && <div className="plan-links">
          <Link className="task-back" href={`/marketing/clientes/${selectedClient.id}`}>Histórico de {selectedClient.name}</Link>
          <Link className="task-back" href={`/marketing/clientes/${selectedClient.id}/plano`}>Configurar plano mensal</Link>
        </div>}
        {selectedClient && <details><summary>Editar cliente: {selectedClient.name}</summary><ClientForm key={selectedClient.id} client={selectedClient} /></details>}
      </div>}
      <nav className="demand-switch" aria-label="Navegação por mês">
        <Link href={href(month.previous)}>Mês anterior</Link>
        <Link href={href(month.current)}>Mês atual</Link>
        <Link href={href(month.next)}>Próximo mês</Link>
      </nav>
      <section className="demand-panel capture-agenda" id="captacoes" aria-labelledby="capture-heading">
        <div className="demand-panel-header">
          <h2 id="capture-heading" className="month-title"><CalendarDays size={19} aria-hidden="true" /> Captações de {month.label}</h2>
          {owner && <Link className="primary-link" href={client ? `/marketing/captacoes/nova?cliente=${client}` : "/marketing/captacoes/nova"}>
            <Plus size={18} aria-hidden="true" /> Agendar captação
          </Link>}
        </div>
        {captureAgenda.error ? <p role="alert" className="task">Não foi possível carregar as captações.</p> :
          !captureAgenda.data?.length ? <p className="task">Nenhuma captação neste mês.</p> :
            <ul className="tasks">{captureAgenda.data.slice(0, pageSize).map((capture) => <li className="task" key={capture.task_id}>
              <div>
                <Link className="task-open" href={`/marketing/captacoes/${capture.task_id}`}>{capture.task.title}</Link>
                <p>{capture.client.name}{capture.location ? ` · ${capture.location}` : ""}</p>
                <p><time dateTime={capture.starts_at}>{taskDate.format(new Date(capture.starts_at))}</time>
                  {" – "}<time dateTime={capture.ends_at}>{taskDate.format(new Date(capture.ends_at))}</time></p>
              </div>
              {capture.task.state === "canceled" ? <span>Cancelada</span> :
                <a className="demand-card-open" href={`/marketing/captacoes/${capture.task_id}/calendario`}><CalendarPlus size={16} aria-hidden="true" /> Adicionar à agenda</a>}
            </li>)}</ul>}
        {(capturePage > 1 || (captureAgenda.data?.length ?? 0) > pageSize) && <nav className="demand-switch list-pagination" aria-label="Páginas de captações">
          {capturePage > 1 && <Link href={href(month.selected, page, capturePage - 1) + "#captacoes"}>Anterior</Link>}
          {(captureAgenda.data?.length ?? 0) > pageSize && <Link href={href(month.selected, page, capturePage + 1) + "#captacoes"}>Próxima</Link>}
        </nav>}
      </section>
      <section className="demand-panel" aria-labelledby="month-title">
        <div className="demand-panel-header"><h2 id="month-title" className="month-title"><CalendarDays size={19} aria-hidden="true" /> {month.label}</h2></div>
        <form action="/marketing" className="marketing-filters">
          <label>Mês<input type="month" name="mes" defaultValue={month.selected} required /></label>
          <label>Cliente<select name="cliente" defaultValue={client ?? ""}>
            <option value="">Todos</option>
            {clientList.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>Formato<select name="formato" defaultValue={format ?? ""}>
            <option value="">Todos</option>
            {Object.entries(marketingFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <button type="submit" className="quiet">Aplicar filtros</button>
        </form>
        {clientList.error && <p className="task" role="alert">Não foi possível carregar os clientes do filtro.</p>}
        {agenda.error ? <p className="task" role="alert">Não foi possível carregar a agenda.</p> :
          !groups.size ? <p className="task">Nenhum conteúdo nesta seleção.</p> :
          [...groups].map(([day, posts]) => <section className="marketing-day" key={day} aria-label={localDay.format(new Date(posts[0].publish_at))}>
            <div className="marketing-day-header">
              <h3>{localDay.format(new Date(posts[0].publish_at))}</h3>
              {owner && <Link href={`/marketing/nova?${new URLSearchParams({ mes: month.selected, dia: day, ...(client ? { cliente: client } : {}) })}`}>
                Agendar neste dia
              </Link>}
            </div>
            <ul className="tasks">
              {posts.map((post) => <li className="task" key={post.task_id}>
                <div><Link className="task-open" href={`/marketing/${post.task_id}`}>{post.hub_tasks.title}</Link>
                <p><Link className="client-history-link" href={`/marketing/clientes/${post.hub_marketing_clients.id}`}>{post.hub_marketing_clients.name}</Link> · {marketingFormats[post.format]}</p></div>
                <div className="task-due">
                  <time dateTime={post.publish_at}>{localTime.format(new Date(post.publish_at))}</time>
                  <span>{post.hub_tasks.state === "canceled" ? "Cancelado" : post.published_at ? "Publicado" :
                    post.hub_tasks.state === "done" ? "Produção concluída" : "Agendado"}</span>
                </div>
              </li>)}
            </ul>
          </section>)}
      </section>
      {(page > 1 || (agenda.data?.length ?? 0) > pageSize) && <nav className="demand-switch list-pagination" aria-label="Páginas da agenda">
        {page > 1 && <Link href={href(month.selected, page - 1)}>Anterior</Link>}
        {(agenda.data?.length ?? 0) > pageSize && <Link href={href(month.selected, page + 1)}>Próxima</Link>}
      </nav>}
    </Workspace>
  );
}

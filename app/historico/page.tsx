import Link from "next/link";
import { requireHubMembership } from "../../lib/hub/membership";
import { taskDate } from "../../lib/hub/tasks";
import { Workspace } from "../components/workspace";

export const dynamic = "force-dynamic";
const pageSize = 30;
type TaskDeletion = { task_id: string; title: string; actor_name: string; reason: string; created_at: string };

export default async function History({ searchParams }: { searchParams: Promise<{ estado?: string; pagina?: string; visao?: string; status?: string }> }) {
  const [{ supabase, userId, membership }, params] = await Promise.all([requireHubMembership(), searchParams]);
  const owner = membership.role === "owner";
  const own = !owner || params.visao === "minhas";
  const state = owner && params.estado === "excluidas" ? "deleted" : params.estado === "canceladas" ? "canceled" : "done";
  const page = params.pagina && /^\d{1,6}$/.test(params.pagina) ? Math.max(1, Number(params.pagina)) : 1;
  const start = (page - 1) * pageSize;
  let query = supabase.from("hub_tasks").select("id,title,due_at,closed_at,assignee_id")
    .eq("organization_id", membership.organization_id).eq("state", state)
    .order("closed_at", { ascending: false, nullsFirst: false }).order("id").range(start, start + pageSize);
  if (own) query = query.eq("assignee_id", userId);
  const [result, roster, deletions] = await Promise.all([
    state !== "deleted" ? query : null,
    state !== "deleted" && owner && !own ? supabase.rpc("hub_active_assignees", { p_org: membership.organization_id }) : null,
    state === "deleted" ? supabase.rpc("hub_task_deletions", { p_org: membership.organization_id, p_offset: start }) : null,
  ]);
  const deletedRows = (deletions?.data ?? []) as TaskDeletion[];
  const total = state === "deleted" ? deletedRows.length : (result?.data?.length ?? 0);
  const names = new Map<string, string>((roster?.data ?? []).map((person: { user_id: string; display_name: string }) => [person.user_id, person.display_name]));
  const href = (targetState = state, personal = own, targetPage = 1) => {
    const query = new URLSearchParams();
    if (targetState === "canceled") query.set("estado", "canceladas");
    if (targetState === "deleted") query.set("estado", "excluidas");
    if (owner && personal && targetState !== "deleted") query.set("visao", "minhas");
    if (targetPage > 1) query.set("pagina", String(targetPage));
    return `/historico?${query}`;
  };
  return (
    <Workspace page="history" name={membership.display_name} owner={owner}>
      <header className="workspace-hero"><div><h1>Histórico de tarefas</h1><p>Consulte o trabalho concluído e o que foi cancelado.</p></div></header>
      {owner && params.status === "excluida" && <p className="notice" role="status">Demanda excluída.</p>}
      <nav className="demand-switch" aria-label="Situação">
        <Link href={href("done")} aria-current={state === "done" ? "page" : undefined}>Concluídas</Link>
        <Link href={href("canceled")} aria-current={state === "canceled" ? "page" : undefined}>Canceladas</Link>
        {owner && <Link href={href("deleted")} aria-current={state === "deleted" ? "page" : undefined}>Excluídas</Link>}
      </nav>
      {owner && state !== "deleted" && <nav className="demand-switch" aria-label="Escopo">
        <Link href={href(state, false)} aria-current={!own ? "page" : undefined}>Equipe</Link>
        <Link href={href(state, true)} aria-current={own ? "page" : undefined}>Minhas tarefas</Link>
      </nav>}
      <section className="demand-panel" aria-labelledby="history-list">
        <div className="demand-panel-header"><h2 id="history-list">{state === "deleted" ? "Registro de exclusões" : state === "done" ? "Concluídas" : "Canceladas"}</h2></div>
        {state === "deleted" ? (deletions?.error ? <p className="task" role="alert">Não foi possível carregar o registro de exclusões.</p> :
          !deletedRows.length ? <p className="task">Nenhuma demanda excluída.</p> :
          <ul className="tasks">{deletedRows.slice(0, pageSize).map((entry) => <li className="task" key={entry.task_id}>
            <div><strong>{entry.title}</strong><p>Excluída por {entry.actor_name}</p><p className="task-brief">{entry.reason}</p></div>
            <time dateTime={entry.created_at}>{taskDate.format(new Date(entry.created_at))}</time>
          </li>)}</ul>) : result?.error ? <p className="task" role="alert">Não foi possível carregar o histórico.</p> :
          !result?.data?.length ? <p className="task">Nenhuma tarefa nesta lista.</p> :
          <ul className="tasks">
            {result.data.slice(0, pageSize).map((task) => <li className="task" key={task.id}>
              <div><Link className="task-open" href={`/tarefas/${task.id}`}>{task.title}</Link>
                {!own && names.has(task.assignee_id) && <p>{names.get(task.assignee_id)}</p>}</div>
              {task.closed_at ? <time dateTime={task.closed_at}>{taskDate.format(new Date(task.closed_at))}</time> : <p>Data de encerramento indisponível</p>}
            </li>)}
          </ul>}
      </section>
      {(page > 1 || total > pageSize) && <nav className="demand-switch list-pagination" aria-label="Páginas do histórico">
        {page > 1 && <Link href={href(state, own, page - 1)}>Anterior</Link>}
        {total > pageSize && <Link href={href(state, own, page + 1)}>Próxima</Link>}
      </nav>}
    </Workspace>
  );
}

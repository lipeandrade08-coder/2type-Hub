import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHubMembership } from "../../../lib/hub/membership";
import { isTaskId, taskDate, type Assignee } from "../../../lib/hub/tasks";
import { Workspace } from "../../components/workspace";
import { Composer, ThreadRefresh } from "../thread-tools";

export const dynamic = "force-dynamic";
const pageSize = 40;

export default async function Thread({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ pagina?: string }>;
}) {
  const [{ id }, { pagina }, { supabase, userId, membership }] = await Promise.all([params, searchParams, requireHubMembership()]);
  const owner = membership.role === "owner";
  if (!isTaskId(id) || (!owner && id !== userId)) notFound();
  const page = pagina && /^\d{1,5}$/.test(pagina) ? Math.max(1, Number(pagina)) : 1;
  const start = (page - 1) * pageSize;
  const [list, roster] = await Promise.all([
    supabase.from("hub_messages").select("id,sender_id,sender_name,body,created_at").eq("organization_id", membership.organization_id)
      .eq("collaborator_id", id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(start, start + pageSize),
    owner ? supabase.rpc("hub_active_assignees", { p_org: membership.organization_id }) : null,
  ]);
  const person = (roster?.data as Assignee[] | undefined)?.find((row) => row.user_id === id && row.role === "collaborator");
  if (roster?.error) throw new Error("Não foi possível carregar a equipe.");
  if (owner && !person) notFound();
  return <Workspace page="chat" name={membership.display_name} owner={owner}>
    {owner && <Link className="task-back" href="/conversas">Todas as conversas</Link>}
    <header className="workspace-hero"><div>
      <h1>{person ? `Conversa com ${person.display_name}` : "Conversa com os donos"}</h1>
      <p>Use este espaço para tirar dúvidas e combinar o trabalho.</p>
    </div></header>
    <section className="demand-panel task-content" aria-label="Mensagens da conversa">
      {list.error ? <p role="alert">Não foi possível carregar as mensagens.</p> : !list.data?.length ?
        <p>Nenhuma mensagem ainda.</p> : <ol className="chat-messages">
          {list.data.slice(0, pageSize).reverse().map((message) => <li className={message.sender_id === userId ? "chat-mine" : ""} key={message.id}>
            <p className="chat-meta"><strong>{message.sender_id === userId ? "Você" : message.sender_name}</strong>
              <time dateTime={message.created_at}>{taskDate.format(new Date(message.created_at))}</time></p>
            <p className="chat-body">{message.body}</p>
          </li>)}
        </ol>}
      <nav className="demand-switch list-pagination" aria-label="Páginas de mensagens">
        {page > 1 && <Link href={`/conversas/${id}?pagina=${page - 1}`}>Mais recentes</Link>}
        {(list.data?.length ?? 0) > pageSize && <Link href={`/conversas/${id}?pagina=${page + 1}`}>Mais antigas</Link>}
      </nav>
      {page === 1 && <><ThreadRefresh /><Composer thread={id} firstId={randomUUID()} /></>}
    </section>
  </Workspace>;
}

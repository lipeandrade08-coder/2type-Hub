import Link from "next/link";
import { redirect } from "next/navigation";
import { requireHubMembership } from "../../lib/hub/membership";
import { Workspace } from "../components/workspace";
import type { Assignee } from "../../lib/hub/tasks";

export const dynamic = "force-dynamic";

export default async function Conversations() {
  const { supabase, userId, membership } = await requireHubMembership();
  if (membership.role !== "owner") redirect(`/conversas/${userId}`);
  const { data, error } = await supabase.rpc("hub_active_assignees", { p_org: membership.organization_id });
  const people = (data as Assignee[] | null)?.filter(({ role }) => role === "collaborator") ?? [];
  return <Workspace page="chat" name={membership.display_name} owner>
    <header className="workspace-hero"><div><h1>Conversas</h1><p>Abra a conversa privada da gestão com um colaborador.</p></div></header>
    <section className="demand-panel" aria-label="Colaboradores">
      {error ? <p className="task" role="alert">Não foi possível carregar a equipe.</p> :
        !people.length ? <p className="task">Nenhum colaborador ativo.</p> :
        <ul className="tasks">{people.map((person) => <li className="task" key={person.user_id}>
          <Link className="task-open" href={`/conversas/${person.user_id}`}>{person.display_name}</Link>
        </li>)}</ul>}
    </section>
  </Workspace>;
}

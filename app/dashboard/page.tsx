import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirstAccessStatus } from "../../lib/hub/first-access";
import { signOut } from "../login/actions";
import { requireHubMembership } from "../../lib/hub/membership";

export const dynamic = "force-dynamic";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});

export default async function Dashboard({ searchParams }: {
  searchParams: Promise<{ visao?: string; erro?: string; status?: string }>;
}) {
  const { supabase, userId, membership } = await requireHubMembership();
  const { visao, erro, status } = await searchParams;
  const { seen, error: firstAccessError } = await getFirstAccessStatus(supabase, userId);
  if (!seen && !firstAccessError && erro !== "saida") redirect("/primeiro-acesso");
  const owner = membership.role === "owner";
  const personal = !owner || visao === "minhas";
  let query = supabase.from("hub_tasks").select("id, title, due_at")
    .eq("organization_id", membership.organization_id).eq("state", "open")
    .order("due_at").order("id").limit(30);
  if (personal) query = query.eq("assignee_id", userId);
  const { data: tasks, error } = await query;

  return (
    <section className="agenda" aria-labelledby="agenda-title">
      <div className="title">
        <div><p>{membership.display_name}</p><h1 id="agenda-title">{personal ? "Minhas demandas" : "Demandas da equipe"}</h1></div>
        <form action={signOut}><button className="quiet">Sair</button></form>
      </div>
      {status === "senha-salva" && <p role="status" className="notice">Senha alterada.</p>}
      {erro === "saida" && <p role="alert" className="notice">Não foi possível encerrar a sessão. Tente novamente.</p>}
      <nav className="filters" aria-label="Navegação do Hub">
        {owner && <>
          <Link href="/dashboard" aria-current={!personal ? "page" : undefined}>Equipe</Link>
          <Link href="/dashboard?visao=minhas" aria-current={personal ? "page" : undefined}>Minhas demandas</Link>
        </>}
        <Link href="/perfil">Meu perfil</Link>
      </nav>
      {error ? <p role="alert" className="notice">Não foi possível carregar as demandas.</p> :
        !tasks?.length ? <p className="task">Nenhuma demanda em aberto.</p> :
        <ul className="tasks" aria-label="Próximos prazos">
          {tasks.map((task) => (
            <li key={task.id} className="task">
              <strong>{task.title}</strong>
              <time dateTime={task.due_at}>{dateTime.format(new Date(task.due_at))}</time>
            </li>
          ))}
        </ul>}
    </section>
  );
}

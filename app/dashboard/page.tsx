import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "../login/actions";
import { createClient } from "../../lib/supabase/server";

export const dynamic = "force-dynamic";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});

export default async function Dashboard({ searchParams }: {
  searchParams: Promise<{ visao?: string; erro?: string }>;
}) {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: identity } = await supabase.auth.getClaims();
  const userId = identity?.claims.sub;
  if (!userId) redirect("/login");

  const { data: memberships, error: membershipError } = await supabase.from("hub_memberships")
    .select("organization_id, display_name, role, hub_organizations!inner(id)").eq("user_id", userId).eq("is_active", true).limit(2);
  if (membershipError || (memberships && memberships.length > 1)) throw new Error("Não foi possível carregar o vínculo com a equipe.");
  if (!memberships?.length) redirect("/login?erro=equipe");

  const membership = memberships[0];
  const { visao, erro } = await searchParams;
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
      {erro === "saida" && <p role="alert" className="notice">Não foi possível encerrar a sessão. Tente novamente.</p>}
      {owner && <nav className="filters" aria-label="Visão de demandas">
        <Link href="/dashboard" aria-current={!personal ? "page" : undefined}>Equipe</Link>
        <Link href="/dashboard?visao=minhas" aria-current={personal ? "page" : undefined}>Minhas demandas</Link>
      </nav>}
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

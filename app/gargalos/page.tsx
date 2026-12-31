import Link from "next/link";
import { reportWeek } from "../../lib/hub/reports";
import { requireHubOwner, taskDate } from "../../lib/hub/tasks";
import { phaseLabels, type ManagementOverview } from "../../lib/hub/workflow";
import { Workspace } from "../components/workspace";

function reviewTime(minutes: number | null) {
  if (minutes === null) return "—";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

export default async function Bottlenecks({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const [{ supabase, membership }, { semana }] = await Promise.all([requireHubOwner(), searchParams]);
  const week = reportWeek(semana);
  const { data, error } = await supabase.rpc("hub_work_overview", { p_org: membership.organization_id, p_week: week.start });
  const result = data as ManagementOverview | null;
  const now = new Date().getTime();
  return <Workspace page="bottlenecks" name={membership.display_name} owner>
    <header className="workspace-hero"><div><h1>Gargalos</h1><p>Veja o que ameaça os prazos e como o trabalho está distribuído.</p></div>
      <Link className="primary-link" href="/relatorios">Relatórios</Link></header>
    {error || !result ? <p role="alert" className="notice">Não foi possível carregar os indicadores.</p> : <>
      <section className="demand-panel task-content workflow-panel">
        <h2>Revisões decididas na semana</h2>
        <p>{week.label}</p>
        <nav className="demand-switch" aria-label="Semanas">
          <Link href={`/gargalos?semana=${week.previous}`}>Semana anterior</Link>
          {week.start !== week.current && <><Link href={`/gargalos?semana=${week.next}`}>Próxima semana</Link><Link href="/gargalos">Semana atual</Link></>}
        </nav>
        <dl className="metrics report-metrics">
          <div className="metric"><dt>Versões revisadas</dt><dd>{result.stats.reviewed}</dd></div>
          <div className="metric"><dt>Versões devolvidas</dt><dd>{result.stats.changes}</dd></div>
          <div className="metric"><dt>Espera média por revisão</dt><dd>{reviewTime(result.stats.reviewMinutes)}</dd></div>
        </dl>
      </section>
      <section className="demand-panel workflow-panel">
        <div className="demand-panel-header"><h2>Demandas em risco agora</h2></div>
        {result.risks.length === 0 ? <p className="task">Nenhum gargalo identificado.</p> : <ul className="tasks">{result.risks.map((item) => <li className="task" key={item.id}>
          <div><Link className="task-open" href={`/tarefas/${item.id}`}>{item.title}</Link>
            <p>{phaseLabels[item.phase]} · {item.person} · <time dateTime={item.due_at}>{taskDate.format(new Date(item.due_at))}</time></p>
            <p>{[
              !item.active && "Responsável inativo", item.blocked_reason && `Bloqueio: ${item.blocked_reason}`,
              Date.parse(item.due_at) < now && "Prazo vencido",
              item.phase === "review" && item.submitted_at && Date.parse(item.submitted_at) <= now - 86_400_000 && "Revisão parada há 24 h ou mais",
              item.phase !== "approved" && item.publish_at && Date.parse(item.publish_at) <= now + 86_400_000 && "Publicação em até 24 h ou vencida",
            ].filter(Boolean).join(" · ")}</p></div>
        </li>)}</ul>}
      </section>
      <section className="demand-panel workflow-panel">
        <div className="demand-panel-header"><h2>Trabalho pendente por pessoa</h2></div>
        {!result.load.length ? <p className="task">Nenhuma ação pendente.</p> : <ul className="tasks">{result.load.map((person, index) => <li className="task" key={index}>
          <div><strong>{person.name}</strong><p>{person.due_this_week} com prazo na semana · {person.overdue} em atraso · {person.pending} em aberto</p></div>
        </li>)}</ul>}
      </section>
    </>}
  </Workspace>;
}

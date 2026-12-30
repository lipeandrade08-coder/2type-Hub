import Link from "next/link";
import { ArrowDownToLine, ChartNoAxesColumnIncreasing, ChevronLeft, ChevronRight, UsersRound } from "lucide-react";
import { requireHubMembership } from "../../lib/hub/membership";
import { onTimeRate, reportWeek, type ReportCounts, type WeeklyReport } from "../../lib/hub/reports";
import { Workspace } from "../components/workspace";

export const dynamic = "force-dynamic";

function Metrics({ counts, title, showPeople }: { counts: ReportCounts; title: string; showPeople?: boolean }) {
  const percentage = onTimeRate(counts);
  const weekly = [
    ["Com prazo na semana", counts.planned],
    ["Iniciadas", counts.started],
    ["Concluídas", counts.completed],
    ["Concluídas no prazo", counts.onTime],
    ["Concluídas com atraso", counts.lateCompleted],
    ["Canceladas", counts.canceled],
    ["Publicações registradas", counts.publications],
  ] as const;
  return <section className="demand-panel task-content report-panel">
    <h2>{title}</h2>
    <h3 className="report-subtitle">Na semana selecionada</h3>
    <dl className="metrics report-metrics">{weekly.map(([label, value]) => <div className="metric" key={label}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}
      <div className="metric"><dt>Conclusões no prazo</dt><dd>{percentage === null ? "—" : `${percentage}%`}</dd></div>
    </dl>
    <h3 className="report-subtitle">Situação atual e acumulado</h3>
    <dl className="metrics report-metrics">
      {showPeople && <div className="metric"><dt>Pessoas com tarefa em andamento</dt><dd>{counts.peopleWorking}</dd></div>}
      <div className="metric"><dt>Em aberto</dt><dd>{counts.open}</dd></div>
      <div className="metric"><dt>Em andamento</dt><dd>{counts.inProgress}</dd></div>
      <div className="metric"><dt>Em atraso agora</dt><dd>{counts.overdue}</dd></div>
      <div className="metric"><dt>Total de tarefas concluídas</dt><dd>{counts.completedTotal}</dd></div>
    </dl>
  </section>;
}

function CompactCounts({ counts }: { counts: ReportCounts }) {
  const rate = onTimeRate(counts);
  return <dl className="compact-counts">
    <div><dt>Prazo na semana</dt><dd>{counts.planned}</dd></div>
    <div><dt>Concluídas na semana</dt><dd>{counts.completed}</dd></div>
    <div><dt>No prazo</dt><dd>{rate === null ? "—" : `${rate}%`}</dd></div>
    <div><dt>Em andamento agora</dt><dd>{counts.inProgress}</dd></div>
    <div><dt>Em atraso agora</dt><dd>{counts.overdue}</dd></div>
    <div><dt>Total concluído</dt><dd>{counts.completedTotal}</dd></div>
  </dl>;
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ semana?: string; visao?: string }> }) {
  const [{ supabase, membership }, params] = await Promise.all([requireHubMembership(), searchParams]);
  const owner = membership.role === "owner";
  const week = reportWeek(params.semana);
  const { data, error } = await supabase.rpc("hub_weekly_report", { p_org: membership.organization_id, p_week: week.start });
  const report = data as WeeklyReport | null;
  const view = params.visao === "setor" && report?.ownSector ? "setor" :
    params.visao === "pessoal" || !owner ? "pessoal" : "empresa";
  const href = (period: string, tab = view) => `/relatorios?semana=${period}&visao=${tab}`;

  return <Workspace page="reports" name={membership.display_name} owner={owner}>
    <header className="workspace-hero">
      <div><h1>Relatórios semanais</h1><p>Acompanhe entregas, prazos e o trabalho em andamento.</p></div>
      {owner && <Link className="primary-link" href="/equipe"><UsersRound size={19} aria-hidden="true" /> Equipe e setores</Link>}
    </header>
    <section className="demand-panel task-content report-period" aria-label="Período do relatório">
      <div>
        <h2><ChartNoAxesColumnIncreasing size={19} aria-hidden="true" /> {week.label}</h2>
        <p>Semanas de segunda a domingo, no horário de Brasília.</p>
      </div>
      <nav className="demand-switch" aria-label="Semanas">
        <Link href={href(week.previous)}><ChevronLeft size={17} aria-hidden="true" /> Anterior</Link>
        {week.start !== week.current && <>
          <Link href={href(week.next)}>Próxima <ChevronRight size={17} aria-hidden="true" /></Link>
          <Link href={href(week.current)}>Semana atual</Link>
        </>}
      </nav>
      {report && !error && <a className="task-open report-export" href={`/api/relatorios?semana=${week.start}&visao=${view}`}>
        <ArrowDownToLine size={17} aria-hidden="true" /> Baixar CSV
      </a>}
    </section>
    <nav className="demand-switch report-tabs" aria-label="Visão do relatório">
      {owner && <Link href={href(week.start, "empresa")} aria-current={view === "empresa" ? "page" : undefined}>Empresa</Link>}
      <Link href={href(week.start, "pessoal")} aria-current={view === "pessoal" ? "page" : undefined}>Meu desempenho</Link>
      {report?.ownSector && <Link href={href(week.start, "setor")} aria-current={view === "setor" ? "page" : undefined}>Meu setor</Link>}
    </nav>
    {error || !report ? <p role="alert" className="notice">Não foi possível carregar o relatório desta semana.</p> : <>
      {view === "empresa" && report.company && report.team && <>
        <dl className="metrics report-metrics team-totals" aria-label="Equipe">
          <div className="metric"><dt>Integrantes ativos</dt><dd>{report.team.active}</dd></div>
          <div className="metric"><dt>Colaboradores ativos</dt><dd>{report.team.collaborators}</dd></div>
          <div className="metric"><dt>Donos ativos</dt><dd>{report.team.owners}</dd></div>
          <div className="metric"><dt>Integrantes inativos</dt><dd>{report.team.inactive}</dd></div>
        </dl>
        <Metrics counts={report.company} title="Visão geral da empresa" showPeople />
        <section className="demand-panel task-content report-panel">
          <h2>Desempenho individual</h2>
          {!report.people?.length ? <p>Nenhum integrante.</p> : <ul className="report-list">
            {report.people.map((person) => <li key={person.id}>
              <h3>{person.name}</h3><p>{person.department ?? "Sem setor"} · {person.active ? person.role === "owner" ? "Gestão" : "Colaboração" : "Inativo"}</p>
              <CompactCounts counts={person.counts} />
            </li>)}
          </ul>}
        </section>
        <section className="demand-panel task-content report-panel">
          <h2>Desempenho por setor</h2>
          <ul className="report-list">
            {report.departments?.map((department) => <li key={department.id ?? "unassigned"}>
              <h3>{department.name}</h3><p>{department.people} {department.people === 1 ? "integrante ativo" : "integrantes ativos"}</p>
              <CompactCounts counts={department.counts} />
            </li>)}
          </ul>
        </section>
      </>}
      {view === "pessoal" && <Metrics counts={report.personal} title="Meu desempenho" />}
      {view === "setor" && report.ownSector && <Metrics counts={report.ownSector.counts} title={report.ownSector.name} showPeople />}
      <details className="demand-panel task-content report-panel report-method">
        <summary>Como os números são calculados</summary>
        <p>Uma pessoa conta como em andamento quando tem pelo menos uma tarefa aberta que ela marcou como iniciada. Isso mede trabalho registrado no Hub.</p>
        <p>O percentual no prazo usa as conclusões da semana. Publicações registradas aparecem em uma contagem própria. A situação atual do trabalho é consultada no momento em que você abre o relatório.</p>
        <p>As tarefas encerradas a partir desta versão preservam o setor do responsável naquele momento. Tarefas antigas sem setor registrado ficam em Sem setor.</p>
      </details>
    </>}
  </Workspace>;
}

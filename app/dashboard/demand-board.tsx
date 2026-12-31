"use client";

import { CalendarClock, Clock3, ListChecks, PanelsTopLeft, Plus, UserRound, UsersRound } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { MouseEvent } from "react";

import type { TaskCardDetails } from "../../lib/hub/task-card";
import { DemandCard } from "../components/demand-card";
export type TaskSummary = Pick<TaskCardDetails, "id" | "title" | "due_at" | "started_at">;
export type TaskList<T> = { tasks: T[]; failed: boolean };
const timeZone = "America/Sao_Paulo";
const dates = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone });
const dayKey = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone });

export function DemandBoard({ personal, team, now }: { personal: TaskList<TaskCardDetails>; team: TaskList<TaskSummary> | null; now: number }) {
  const params = useSearchParams();
  const isPersonal = !team || params.get("visao") === "minhas";
  const list = isPersonal ? personal : team;
  const today = dayKey.format(now);
  const overdue = list.tasks.filter((task) => Date.parse(task.due_at) < now).length;
  const dueToday = list.tasks.filter((task) => Date.parse(task.due_at) >= now && dayKey.format(new Date(task.due_at)) === today).length;
  const title = isPersonal ? "Minhas demandas" : "Demandas da equipe";

  function switchView(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (event.currentTarget.href !== window.location.href) {
      window.history.pushState(null, "", event.currentTarget.href);
    }
  }

  return (
    <section aria-labelledby="agenda-title">
      <header className="workspace-hero">
        <div>
          <h1 id="agenda-title">{title}</h1>
          <p>{isPersonal ? "Acompanhe o que está com você e os próximos prazos." : "Acompanhe o trabalho em aberto e os próximos prazos da equipe."}</p>
        </div>
        {team ? <Link href="/tarefas/nova" className="primary-link"><Plus size={19} aria-hidden="true" /> Nova tarefa</Link> :
          <div className="hero-icon" aria-hidden="true"><PanelsTopLeft size={54} strokeWidth={1.35} /></div>}
      </header>

      {team && <nav className="demand-switch" aria-label="Visão de demandas">
        <a href="/dashboard" aria-current={!isPersonal ? "page" : undefined} onClick={switchView}><UsersRound size={17} aria-hidden="true" /> Equipe</a>
        <a href="/dashboard?visao=minhas" aria-current={isPersonal ? "page" : undefined} onClick={switchView}><UserRound size={17} aria-hidden="true" /> Minhas demandas</a>
      </nav>}

      {list.failed ? <p role="alert" className="notice">Não foi possível carregar as demandas.</p> : <>
        <dl className="metrics" aria-label="Resumo das demandas na lista">
          <div className="metric"><dt><ListChecks size={18} aria-hidden="true" /> Na lista</dt><dd>{list.tasks.length}</dd></div>
          <div className="metric"><dt><CalendarClock size={18} aria-hidden="true" /> Vencem hoje</dt><dd>{dueToday}</dd></div>
          <div className="metric"><dt><Clock3 size={18} aria-hidden="true" /> Em atraso</dt><dd>{overdue}</dd></div>
        </dl>

        <section className="demand-panel" aria-labelledby="open-title">
          <div className="demand-panel-header">
            <h2 id="open-title">Em aberto</h2>
            {list.tasks.length > 0 && <p>Ordem de prazo</p>}
          </div>
          {!list.tasks.length ? <div className="demand-empty">
            <div className="empty-icon"><ListChecks size={28} strokeWidth={1.45} aria-hidden="true" /></div>
            <p><strong>Nenhuma demanda em aberto</strong></p>
            <p>{isPersonal ? "As demandas atribuídas a você aparecem aqui." : "As demandas da equipe aparecem aqui conforme forem atribuídas."}</p>
          </div> :
            <ul className={isPersonal ? "demand-cards" : "tasks"} aria-label="Próximos prazos">
              {isPersonal ? personal.tasks.map((task) => <li key={task.id}><DemandCard task={task} now={now} /></li>) : team.tasks.map((task) => (
                <li key={task.id} className="task">
                  <Link className="task-open" href={`/tarefas/${task.id}`}>{task.title}</Link>
                  <div className="task-due">
                    {task.started_at && <span className="task-in-progress">Em andamento</span>}
                    {Date.parse(task.due_at) < now && <span className="task-overdue">Em atraso</span>}
                    <time dateTime={task.due_at}>{dates.format(new Date(task.due_at))}</time>
                  </div>
                </li>
              ))}
            </ul>}
        </section>
      </>}
    </section>
  );
}

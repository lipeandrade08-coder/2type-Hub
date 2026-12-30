import { ArrowUpRight, CalendarClock, ExternalLink } from "lucide-react";
import Link from "next/link";
import { taskResourceUrl, type TaskCardDetails, type TaskResource } from "../../lib/hub/task-card";

const dates = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});
const formats: Record<string, string> = { video: "Vídeo", photo: "Foto", post: "Post" };

export function ResourceLinks({ links }: { links: TaskResource[] }) {
  const resources = links.map(({ url, label }) => ({ href: taskResourceUrl(url), label })).filter(({ href }) => href);
  return resources.length > 0 && <ul className="demand-resources" aria-label="Links de trabalho">
    {resources.map(({ href, label }, index) => <li key={index}>
      <a href={href ?? undefined} target="_blank" rel="noopener noreferrer" aria-label={`${label} (abre em nova aba)`}>
        <ExternalLink size={15} aria-hidden="true" /> {label}
      </a>
    </li>)}
  </ul>;
}

export function DemandCard({ task, now }: { task: TaskCardDetails; now?: number }) {
  const marketing = Array.isArray(task.marketing) ? task.marketing[0] : task.marketing;
  const capture = Array.isArray(task.capture) ? task.capture[0] : task.capture;
  const meeting = capture?.meeting_url && taskResourceUrl(capture.meeting_url);
  const overdue = now !== undefined && task.state === "open" && Date.parse(task.due_at) < now;
  const status = task.state === "done" ? "Concluída" : task.state === "canceled" ? "Cancelada" :
    task.started_at ? "Em andamento" : "Em aberto";

  return <article className="demand-card">
    <div className="demand-card-tags">
      <span className="demand-card-sector">{task.sector?.name ?? (capture ? "Captação" : marketing ? "Marketing" : "Geral")}</span>
      <span className="demand-card-state">{status}</span>
      {overdue && <span className="task-overdue">Em atraso</span>}
    </div>
    <h3>{task.title}</h3>
    <p className="demand-card-due">
      <CalendarClock size={17} aria-hidden="true" /> Prazo <time dateTime={task.due_at}>{dates.format(new Date(task.due_at))}</time>
    </p>
    {capture && <p className="demand-card-context">
      {capture.client?.name && `${capture.client.name} · `}
      <time dateTime={capture.starts_at}>{dates.format(new Date(capture.starts_at))}</time>{" a "}
      <time dateTime={capture.ends_at}>{dates.format(new Date(capture.ends_at))}</time>
      {capture.location && ` · ${capture.location}`}
    </p>}
    {marketing && <p className="demand-card-context">
      {[marketing.client?.name, formats[marketing.format]].filter(Boolean).join(" · ")}
      {" · Publicação prevista em "}<time dateTime={marketing.publish_at}>{dates.format(new Date(marketing.publish_at))}</time>
    </p>}
    {task.brief && <details className="demand-card-instructions" open>
      <summary>O que fazer</summary><p>{task.brief}</p>
    </details>}
    <ResourceLinks links={meeting ? [...task.resource_links, { label: "Mapa ou reunião", url: meeting }] : task.resource_links} />
    {capture && task.state !== "canceled" && <a className="demand-card-open" href={`/marketing/captacoes/${task.id}/calendario`}>Adicionar à agenda</a>}
    <Link className="demand-card-open" href={`/tarefas/${task.id}`}>
      Abrir demanda <ArrowUpRight size={17} aria-hidden="true" />
    </Link>
  </article>;
}

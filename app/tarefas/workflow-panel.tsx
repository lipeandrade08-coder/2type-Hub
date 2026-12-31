import { taskResourceUrl } from "../../lib/hub/task-card";
import { taskDate } from "../../lib/hub/tasks";
import { phaseLabels, type ReviewFlow } from "../../lib/hub/workflow";
import { WorkflowForm } from "./workflow-form";

const reviewOutcomes = { approve: "Aprovada", request_changes: "Ajustes solicitados" };

export function WorkflowPanel({ id, version, flow, userId, canWork }: {
  id: string; version: number; flow: ReviewFlow; userId: string; canWork: boolean;
}) {
  const publication = flow.publication_url ? taskResourceUrl(flow.publication_url) : null;
  return <section id="revisao" className="demand-panel task-content workflow-panel">
    <h2>Revisão e publicação</h2>
    <p><strong>{flow.phase === "approved" ? "Aprovada · aguarda publicação" : phaseLabels[flow.phase]}</strong></p>
    <p>Revisão com {flow.reviewer_name} até {taskDate.format(new Date(flow.review_due_at))} · Publicação com {flow.publisher_name}</p>
    {publication && <a className="task-open" href={publication} target="_blank" rel="noopener noreferrer">Abrir publicação registrada</a>}
    {flow.versions.length > 0 && <ol className="workflow-versions" aria-label="Versões enviadas">
      {flow.versions.map((version) => {
        const url = taskResourceUrl(version.drive_url);
        return <li key={version.round}>
          <strong>Versão {version.round}</strong> · {version.review_decision ? reviewOutcomes[version.review_decision] : "Aguardando revisão"}
          {url && <> · <a className="task-open" href={url} target="_blank" rel="noopener noreferrer">Abrir versão no Drive</a></>}
          {version.note && <p className="task-brief">{version.note}</p>}
        </li>;
      })}
    </ol>}
    {canWork && (flow.phase === "production" || flow.phase === "changes") && <WorkflowForm key={version} id={id} version={version} kind="submit" />}
    {flow.phase === "review" && userId === flow.reviewer_id && <div className="task-operations">
      <WorkflowForm key={`approve-${version}`} id={id} version={version} kind="approve" />
      <details><summary>Pedir ajustes</summary><WorkflowForm key={`changes-${version}`} id={id} version={version} kind="request_changes" /></details>
    </div>}
    {flow.phase === "approved" && userId === flow.publisher_id && <WorkflowForm key={version} id={id} version={version} kind="publish" />}
  </section>;
}

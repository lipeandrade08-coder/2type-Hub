"use client";

import { useActionState } from "react";
import type { Assignee } from "../../lib/hub/tasks";
import type { ReviewFlow } from "../../lib/hub/workflow";
import { SubmitButton } from "../components/submit-button";
import { changeWorkflow } from "./workflow-actions";

type FormAction = Parameters<typeof changeWorkflow>[2];
const actionLabels: Record<FormAction, string> = {
  setup: "Salvar responsáveis e prazo", submit: "Enviar para revisão", approve: "Aprovar versão",
  request_changes: "Pedir ajustes", publish: "Registrar publicação", block: "Sinalizar bloqueio", unblock: "Remover bloqueio",
};

export function WorkflowForm({ id, version, kind, today = false, settings }: {
  id: string; version: number; kind: FormAction; today?: boolean;
  settings?: { people: Assignee[]; producer: string; due: string; flow: ReviewFlow | null };
}) {
  const [result, action] = useActionState(changeWorkflow.bind(null, id, version, kind, today), { error: "" });
  return <form className="task-form workflow-form" action={action}>
    {kind === "setup" && settings && <>
      <div className="task-form-pair">
        <label>Quem revisa<select name="reviewer" required defaultValue={settings.flow?.reviewer_id ?? ""}>
          <option value="">Selecione</option>
          {settings.people.filter(({ user_id }) => user_id !== settings.producer).map((person) =>
            <option key={person.user_id} value={person.user_id}>{person.display_name}</option>)}
        </select></label>
        <label>Quem publica<select name="publisher" required defaultValue={settings.flow?.publisher_id ?? ""}>
          <option value="">Selecione</option>
          {settings.people.map((person) => <option key={person.user_id} value={person.user_id}>{person.display_name}</option>)}
        </select></label>
      </div>
      <label>Prazo de revisão (horário de Brasília)<input type="datetime-local" name="due" required defaultValue={settings.due} /></label>
    </>}
    {(kind === "submit" || kind === "publish") && <label>
      {kind === "submit" ? "Link do Drive ou Google Docs" : "Link da publicação"}
      <input type="url" name="url" required maxLength={2048} placeholder="https://…" />
    </label>}
    {(kind === "request_changes" || kind === "block") && <label>
      {kind === "block" ? "O que está impedindo o trabalho?" : "O que precisa mudar?"}
      <textarea name="note" rows={2} required maxLength={500} />
    </label>}
    <SubmitButton className={kind === "block" || kind === "unblock" ? "quiet" : undefined} pendingLabel="Salvando…">{actionLabels[kind]}</SubmitButton>
    {result.error && <p role="alert" className="notice">{result.error}</p>}
  </form>;
}

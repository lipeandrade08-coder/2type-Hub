"use client";

import { useActionState, useState } from "react";
import type { Assignee, TaskFields } from "../../lib/hub/tasks";
import { SubmitButton } from "../components/submit-button";
import { saveTask, transitionTask } from "./actions";

export function TaskForm({ id, version, initial, assignees }: {
  id: string; version: number | null; initial: TaskFields; assignees: Assignee[];
}) {
  const [result, action] = useActionState(saveTask.bind(null, id, version), { error: "" });
  const inactive = initial.assignee && !assignees.some((person) => person.user_id === initial.assignee);
  const [fields, setFields] = useState({ ...initial, assignee: inactive ? "" : initial.assignee, reason: "" });
  const changeReasonRequired = version !== null && (fields.assignee !== initial.assignee || fields.due !== initial.due);
  return (
    <form className="task-form" action={action}>
      <label>Título<input name="title" required maxLength={160} value={fields.title} onChange={(event) => setFields({ ...fields, title: event.target.value })} /></label>
      <label>Descrição <textarea name="brief" rows={4} maxLength={4000} value={fields.brief} onChange={(event) => setFields({ ...fields, brief: event.target.value })} /></label>
      <div className="task-form-pair">
        <label>Responsável
          <select name="assignee" required value={fields.assignee} onChange={(event) => setFields({ ...fields, assignee: event.target.value })}>
            <option value="" disabled>Selecione alguém da equipe</option>
            {assignees.map((person) => <option key={person.user_id} value={person.user_id}>{person.display_name}</option>)}
          </select>
        </label>
        <label>Prazo (horário de Brasília)
          <input name="due" type="datetime-local" required value={fields.due} onChange={(event) => setFields({ ...fields, due: event.target.value })} />
        </label>
      </div>
      {version !== null && <label>Motivo da alteração
        <input name="reason" maxLength={500} required={changeReasonRequired} value={fields.reason}
          onChange={(event) => setFields({ ...fields, reason: event.target.value })} />
      </label>}
      {inactive && <p>O responsável anterior está inativo. Selecione uma pessoa da equipe.</p>}
      {result.error && <p className="notice" role="alert">{result.error}</p>}
      <SubmitButton pendingLabel="Salvando…" disabled={!assignees.length}>
        {version === null ? "Criar e avisar responsável" : "Salvar alterações"}
      </SubmitButton>
    </form>
  );
}

export function TaskAction({ id, version, kind, label, className }: {
  id: string; version: number; kind: "remind" | "complete" | "cancel" | "start"; label: string; className?: string;
}) {
  const [result, action] = useActionState(transitionTask.bind(null, id, version, kind), { error: "" });
  return (
    <form className="task-action" action={action}>
      {kind === "cancel" && <label>Motivo do cancelamento<input name="reason" required maxLength={500} /></label>}
      <SubmitButton pendingLabel="Aguarde…" className={className}>{label}</SubmitButton>
      {result.error && <p className="notice" role="alert">{result.error}</p>}
    </form>
  );
}

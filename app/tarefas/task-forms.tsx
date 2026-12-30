"use client";

import { useActionState, useState } from "react";
import type { DirectoryMember } from "../../lib/hub/reports";
import { maxTaskResources } from "../../lib/hub/task-card";
import type { TaskFields } from "../../lib/hub/tasks";
import { SubmitButton } from "../components/submit-button";
import { manageTask, saveTask, transitionTask, type TaskManagementView } from "./actions";

export function TaskForm({ id, version, initial, assignees }: {
  id: string; version: number | null; initial: TaskFields; assignees: DirectoryMember[];
}) {
  const [result, action] = useActionState(saveTask.bind(null, id, version), { error: "" });
  const inactive = initial.assignee && !assignees.some((person) => person.user_id === initial.assignee);
  const [fields, setFields] = useState({ ...initial, assignee: inactive ? "" : initial.assignee, sector: inactive ? "" : initial.sector, reason: "" });
  const sectors = assignees.find((person) => person.user_id === fields.assignee)?.sectors ?? [];
  const [linkSlots, setLinkSlots] = useState(() => Array.from({ length: Math.max(1, initial.links.length) }, (_, key) => key));
  const [nextSlot, setNextSlot] = useState(linkSlots.length);
  const changeReasonRequired = version !== null && (fields.assignee !== initial.assignee || fields.due !== initial.due);
  return (
    <form className="task-form" action={action}>
      <label>Título<input name="title" required maxLength={160} value={fields.title} onChange={(event) => setFields({ ...fields, title: event.target.value })} /></label>
      <label>Descrição <textarea name="brief" rows={4} maxLength={4000} value={fields.brief} onChange={(event) => setFields({ ...fields, brief: event.target.value })} /></label>
      <div className="task-form-pair">
        <label>Responsável
          <select name="assignee" required value={fields.assignee} onChange={(event) => {
            const assignee = event.target.value;
            const assignedSectors = assignees.find((person) => person.user_id === assignee)?.sectors ?? [];
            setFields({ ...fields, assignee, sector: assignedSectors.length === 1 ? assignedSectors[0].id : "" });
          }}>
            <option value="" disabled>Selecione alguém da equipe</option>
            {assignees.map((person) => <option key={person.user_id} value={person.user_id}>{person.display_name}</option>)}
          </select>
        </label>
        <label>Prazo (horário de Brasília)
          <input name="due" type="datetime-local" required value={fields.due} onChange={(event) => setFields({ ...fields, due: event.target.value })} />
        </label>
      </div>
      <label>Setor da demanda
        <select name="sector" value={fields.sector} onChange={(event) => setFields({ ...fields, sector: event.target.value })}>
          <option value="">Geral</option>
          {fields.sector && !sectors.some(({ id }) => id === fields.sector) &&
            <option value={fields.sector}>Setor registrado nesta tarefa</option>}
          {sectors.map((sector) => <option key={sector.id} value={sector.id}>{sector.name}</option>)}
        </select>
      </label>
      <fieldset className="task-resource-editor">
        <legend>Links de trabalho (opcional)</legend>
        {linkSlots.map((key, index) => <div className="resource-edit-row" key={key}>
          <label>Nome do link<input name="linkLabel" defaultValue={initial.links[key]?.label} maxLength={80} placeholder="Ex.: Briefing no Drive" /></label>
          <label>URL<input name="linkUrl" type="url" defaultValue={initial.links[key]?.url} maxLength={2048} placeholder="https://…" /></label>
          <button type="button" className="quiet" aria-label={`Remover link ${index + 1}`} onClick={() => setLinkSlots(linkSlots.filter((slot) => slot !== key))}>Remover</button>
        </div>)}
        {linkSlots.length < maxTaskResources && <button type="button" className="quiet" onClick={() => {
          setLinkSlots([...linkSlots, nextSlot]);
          setNextSlot(nextSlot + 1);
        }}>Adicionar link</button>}
      </fieldset>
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
  id: string; version: number; kind: "remind" | "complete" | "start"; label: string; className?: string;
}) {
  const [result, action] = useActionState(transitionTask.bind(null, id, version, kind), { error: "" });
  return (
    <form className="task-action" action={action}>
      <SubmitButton pendingLabel="Aguarde…" className={className}>{label}</SubmitButton>
      {result.error && <p className="notice" role="alert">{result.error}</p>}
    </form>
  );
}

function ManagementForm({ id, version, kind, view }: {
  id: string; version: number; kind: "cancel" | "delete"; view: TaskManagementView;
}) {
  const [result, action] = useActionState(manageTask.bind(null, id, version, kind, view), { error: "" });
  const deleting = kind === "delete";
  return <details className="task-management-option">
    <summary>{deleting ? "Excluir demanda" : "Cancelar demanda"}</summary>
    <form className="task-form" action={action}>
      <p>{deleting ? "A demanda sai do painel, da agenda e dos relatórios. A exclusão fica registrada no histórico da gestão." :
        "A demanda passa para Canceladas no histórico, e o responsável recebe um aviso no Hub."}</p>
      <label>{deleting ? "Motivo da exclusão" : "Motivo do cancelamento"}<textarea name="reason" rows={2} required maxLength={500} /></label>
      {deleting && <label className="check-row"><input type="checkbox" name="confirm" value="yes" required /> Confirmo a exclusão desta demanda</label>}
      <SubmitButton pendingLabel="Aguarde…" className={deleting ? "danger-button" : "quiet"}>
        {deleting ? "Confirmar exclusão" : "Confirmar cancelamento"}
      </SubmitButton>
      {result.error && <p className="notice" role="alert">{result.error}</p>}
    </form>
  </details>;
}

export function TaskManagement({ id, version, canCancel, view = "task" }: {
  id: string; version: number; canCancel: boolean; view?: TaskManagementView;
}) {
  return <section className="demand-panel task-content task-management">
    <h2>Gerenciar demanda</h2>
    {canCancel && <ManagementForm id={id} version={version} kind="cancel" view={view} />}
    <ManagementForm id={id} version={version} kind="delete" view={view} />
  </section>;
}

"use client";

import { useActionState } from "react";
import { marketingFormats } from "../../lib/hub/marketing";
import type { Assignee } from "../../lib/hub/tasks";
import { SubmitButton } from "../components/submit-button";
import { generateMarketingMonth, saveMarketingRule } from "./plan-actions";

export const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export type Rule = { id: string; title: string; format: string; weekdays: number[]; local_time: string; lead_days: number; assignee_id: string; active: boolean };

export function RuleForm({ client, team, rule }: { client: string; team: Assignee[]; rule?: Rule }) {
  const [state, action] = useActionState(saveMarketingRule.bind(null, client, rule?.id ?? null), { error: "" });
  return <form action={action} className="task-form">
    <label>Título da demanda<input name="title" required maxLength={160} defaultValue={rule?.title} /></label>
    <div className="task-form-pair">
      <label>Formato<select name="format" required defaultValue={rule?.format ?? "video"}>
        {Object.entries(marketingFormats).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Horário de Brasília<input name="time" type="time" required defaultValue={rule?.local_time.slice(0, 5)} /></label>
    </div>
    <fieldset className="plan-days"><legend>Dias da semana</legend>
      {weekdays.map((day, i) => <label key={day}><input name="weekday" type="checkbox" value={i + 1} defaultChecked={rule?.weekdays.includes(i + 1)} />{day}</label>)}
    </fieldset>
    <div className="task-form-pair">
      <label>Responsável<select name="assignee" defaultValue={rule?.assignee_id ?? ""} required>
        <option value="" disabled>Selecione um integrante</option>
        {team.map((person) => <option key={person.user_id} value={person.user_id}>{person.display_name}</option>)}
        {rule && !team.some((person) => person.user_id === rule.assignee_id) && <option value={rule.assignee_id}>Integrante inativo</option>}
      </select></label>
      <label>Dias de antecedência para produção<input type="number" name="lead" min={0} max={30} step={1} required defaultValue={rule?.lead_days ?? 0} /></label>
    </div>
    <label className="check-row"><input type="checkbox" name="active" defaultChecked={rule?.active ?? true} /> Horário ativo no plano</label>
    {state.error && <p role="alert">{state.error}</p>}
    <SubmitButton pendingLabel="Salvando…" disabled={!team.length}>Salvar horário</SubmitButton>
  </form>;
}

export function GenerateMonth({ client, month, planned }: { client: string; month: string; planned: number }) {
  const [state, action] = useActionState(() => generateMarketingMonth(client, month), { error: "" });
  return <form action={action} className="task-action">
    <SubmitButton pendingLabel="Gerando…" disabled={planned === 0}>Gerar {planned} {planned === 1 ? "demanda" : "demandas"}</SubmitButton>
    {state.error && <p role="alert">{state.error}</p>}
  </form>;
}

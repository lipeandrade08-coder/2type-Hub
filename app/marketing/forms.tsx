"use client";

import { useActionState, useState } from "react";
import type { Assignee } from "../../lib/hub/tasks";
import { marketingFormats, type MarketingClient } from "../../lib/hub/marketing";
import { WeekdayFields } from "./weekday-fields";
import { SubmitButton } from "../components/submit-button";
import { publishPost, saveMarketingClient, savePost } from "./actions";

export function ClientForm({ client }: { client?: MarketingClient }) {
  const [result, action] = useActionState(saveMarketingClient.bind(null, client?.id ?? null), { error: "" });
  const [name, setName] = useState(client?.name ?? "");
  const [plan, setPlan] = useState(client?.plan ?? "");
  return <form action={action} className="task-form">
    <label>Nome do cliente<input name="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
    <label>Plano de marketing <textarea name="plan" rows={3} maxLength={1000} value={plan} onChange={(e) => setPlan(e.target.value)} /></label>
    {result.error && <p role="alert" className="notice">{result.error}</p>}
    <SubmitButton pendingLabel="Salvando…">{client ? "Salvar cliente" : "Cadastrar cliente"}</SubmitButton>
  </form>;
}

export function PostForm({ id, version, clients, assignees = [], initial }: {
  id: string; version: number | null; clients: MarketingClient[]; assignees?: Assignee[];
  initial?: { client: string; format: string; date: string; month?: string };
}) {
  const [result, action] = useActionState(savePost.bind(null, id, version), { error: "" });
  const [weekly, setWeekly] = useState(false);
  const [fields, setFields] = useState({
    client: initial?.client ?? "", format: initial?.format ?? "", date: initial?.date ?? "",
    title: "", brief: "", assignee: "", production: "",
  });
  return <form action={action} className="task-form">
    {version === null && <>
      <label>Título do conteúdo<input name="title" required maxLength={160} value={fields.title} onChange={(e) => setFields({ ...fields, title: e.target.value })} /></label>
      <label>Descrição <textarea name="brief" rows={3} maxLength={4000} value={fields.brief} onChange={(e) => setFields({ ...fields, brief: e.target.value })} /></label>
    </>}
    <div className="task-form-pair">
      <label>Cliente<select name="client" required value={fields.client} onChange={(e) => setFields({ ...fields, client: e.target.value })}>
        <option value="" disabled>Selecione um cliente</option>
        {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
      </select></label>
      <label>Formato<select name="format" required value={fields.format} onChange={(e) => setFields({ ...fields, format: e.target.value })}>
        <option value="" disabled>Selecione o formato</option>
        {Object.entries(marketingFormats).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    {version === null && <fieldset className="plan-days">
      <legend>Frequência</legend>
      <label><input type="radio" name="mode" value="single" checked={!weekly} onChange={() => setWeekly(false)} /> Uma data</label>
      <label><input type="radio" name="mode" value="weekly" checked={weekly} onChange={() => setWeekly(true)} /> Dias da semana</label>
    </fieldset>}
    {weekly ? <WeekdayFields initialMonth={initial?.month ?? ""} /> : <label>Publicação (horário de Brasília)<input name="publish_at" type="datetime-local" required value={fields.date} onChange={(e) => setFields({ ...fields, date: e.target.value })} /></label>}
    {version === null && <div className="task-form-pair">
      <label>Responsável<select name="assignee" required value={fields.assignee} onChange={(e) => setFields({ ...fields, assignee: e.target.value })}>
        <option value="" disabled>Selecione o responsável</option>
        {assignees.map((person) => <option key={person.user_id} value={person.user_id}>{person.display_name}</option>)}
      </select></label>
      {weekly ? <label key="weekly-deadline">Antecedência da produção (dias)<input type="number" name="lead" min={0} max={30} defaultValue={0} required /></label> :
      <label key="single-deadline">Prazo de produção (opcional)<input name="production_due" type="datetime-local" value={fields.production} onChange={(e) => setFields({ ...fields, production: e.target.value })} /></label>}
    </div>}
    {version === null && !weekly && <p>Sem prazo de produção, será usado o horário da publicação.</p>}
    {result.error && <p role="alert" className="notice">{result.error}</p>}
    <SubmitButton pendingLabel="Salvando…" disabled={!clients.length || (version === null && !assignees.length)}>
      {version === null ? (weekly ? "Agendar todas as datas" : "Agendar e atribuir produção") : "Salvar agendamento"}
    </SubmitButton>
  </form>;
}

export function PublishForm({ id, version }: { id: string; version: number }) {
  const [result, action] = useActionState(() => publishPost(id, version), { error: "" });
  return <form action={action} className="task-action">
    <SubmitButton pendingLabel="Registrando…">Registrar como publicado</SubmitButton>
    {result.error && <p role="alert" className="notice">{result.error}</p>}
  </form>;
}

"use client";

import { useActionState, useState } from "react";
import type { CaptureAssignee } from "../../../lib/hub/captures";
import type { MarketingClient } from "../../../lib/hub/marketing";
import { SubmitButton } from "../../components/submit-button";
import { saveCapture } from "./actions";

type Fields = {
  title: string; brief: string; client: string; assignee: string; sector: string;
  start: string; end: string; location: string; meeting: string;
};

export function CaptureForm({ id, versions, clients, people, initial }: {
  id: string; versions?: { capture: number; task: number };
  clients: MarketingClient[]; people: CaptureAssignee[]; initial: Fields;
}) {
  const [result, action] = useActionState(saveCapture.bind(null, id, versions?.capture ?? null, versions?.task ?? null), { error: "" });
  const [fields, setFields] = useState(initial);
  const sectors = people.find(({ user_id }) => user_id === fields.assignee)?.sectors ?? [];
  const change = (name: keyof Fields, value: string) => setFields((old) => ({ ...old, [name]: value }));
  return <form className="task-form" action={action}>
    <label>Título da captação<input name="title" value={fields.title} maxLength={160} required onChange={(event) => change("title", event.target.value)} /></label>
    <div className="task-form-pair">
      <label>Cliente<select name="client" required value={fields.client} onChange={(event) => change("client", event.target.value)}>
        <option value="">Selecione um cliente</option>
        {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
      </select></label>
      <label>Responsável<select name="assignee" required value={fields.assignee} onChange={(event) => {
        const assignee = event.target.value;
        const options = people.find(({ user_id }) => user_id === assignee)?.sectors ?? [];
        setFields({ ...fields, assignee, sector: options.length === 1 ? options[0].id : "" });
      }}>
        <option value="">Selecione um integrante</option>
        {people.map((person) => <option key={person.user_id} value={person.user_id}>{person.display_name}</option>)}
      </select></label>
    </div>
    <label>Setor da demanda<select name="sector" value={fields.sector} onChange={(event) => change("sector", event.target.value)}>
      <option value="">Geral</option>
      {fields.sector && !sectors.some(({ id }) => id === fields.sector) &&
        <option value={fields.sector}>Setor registrado nesta tarefa</option>}
      {sectors.map((sector) => <option key={sector.id} value={sector.id}>{sector.name}</option>)}
    </select></label>
    <div className="task-form-pair">
      <label>Início (horário de Brasília)<input type="datetime-local" name="start" required value={fields.start} onChange={(event) => change("start", event.target.value)} /></label>
      <label>Fim (horário de Brasília)<input type="datetime-local" name="end" required value={fields.end} onChange={(event) => change("end", event.target.value)} /></label>
    </div>
    <div className="task-form-pair">
      <label>Local ou endereço<input name="location" maxLength={240} value={fields.location} onChange={(event) => change("location", event.target.value)} /></label>
      <label>Link do mapa ou reunião<input type="url" name="meeting" maxLength={2048} value={fields.meeting} onChange={(event) => change("meeting", event.target.value)} /></label>
    </div>
    <label>Instruções<textarea name="brief" maxLength={4000} rows={4} value={fields.brief} onChange={(event) => change("brief", event.target.value)} /></label>
    {versions && <label>Motivo da alteração<input name="reason" maxLength={500}
      required={initial.start !== fields.start || initial.end !== fields.end || initial.assignee !== fields.assignee} /></label>}
    {result.error && <p role="alert" className="notice">{result.error}</p>}
    <SubmitButton pendingLabel="Salvando…" disabled={!people.length || !clients.length}>
      {versions ? "Salvar captação" : "Agendar e avisar responsável"}
    </SubmitButton>
  </form>;
}

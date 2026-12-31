"use client";

import { useActionState, useState } from "react";
import type { Department, DirectoryMember } from "../../lib/hub/reports";
import { SubmitButton } from "../components/submit-button";
import { assignDepartments, saveDepartment } from "./actions";

export function DepartmentForm({ department }: { department?: Department }) {
  const [state, action] = useActionState(saveDepartment.bind(null, department?.id ?? null), { error: "" });
  const [name, setName] = useState(department?.name ?? "");
  const [description, setDescription] = useState(department?.description ?? "");
  return <form className="task-form" action={action}>
    <label>Nome do setor<input name="name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
    <label>Descrição (opcional)<textarea name="description" rows={2} maxLength={240} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
    <SubmitButton pendingLabel="Salvando…">{department ? "Salvar setor" : "Criar setor"}</SubmitButton>
    {state.error && <p role="alert">{state.error}</p>}
  </form>;
}

export function MemberSectorForm({ person, departments }: { person: Pick<DirectoryMember, "user_id" | "display_name" | "sectors">; departments: Pick<Department, "id" | "name">[] }) {
  const [state, action] = useActionState(assignDepartments.bind(null, person.user_id), { error: "" });
  const original = person.sectors.map(({ id }) => id);
  const [selected, setSelected] = useState(original);
  const changed = original.length !== selected.length || original.some((id) => !selected.includes(id));
  return <details className="sector-editor">
    <summary>Editar setores</summary>
    <form className="task-form assign-sector" action={action}>
      <fieldset className="plan-days">
        <legend>Setores de {person.display_name}</legend>
        {departments.map((department) => <label key={department.id}>
          <input type="checkbox" name="department" value={department.id} checked={selected.includes(department.id)}
            onChange={({ target: { checked } }) => setSelected((current) => checked ?
              [...current, department.id] : current.filter((id) => id !== department.id))} />
          {department.name}
        </label>)}
      </fieldset>
      <SubmitButton pendingLabel="Salvando…" className="quiet" disabled={!changed}>Salvar setores</SubmitButton>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  </details>;
}

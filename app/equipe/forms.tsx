"use client";

import { useActionState, useState } from "react";
import type { Department, DirectoryMember } from "../../lib/hub/reports";
import { SubmitButton } from "../components/submit-button";
import { assignDepartment, saveDepartment } from "./actions";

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

export function MemberSectorForm({ person, departments }: { person: DirectoryMember; departments: Department[] }) {
  const [state, action] = useActionState(assignDepartment.bind(null, person.user_id), { error: "" });
  const [selected, setSelected] = useState(person.department_id ?? "");
  return <form className="task-form assign-sector" action={action}>
    <label><span className="sr-only">Setor de {person.display_name}</span>
      <select name="department" value={selected} onChange={(event) => setSelected(event.target.value)}>
        <option value="">Sem setor</option>
        {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
      </select>
    </label>
    <SubmitButton pendingLabel="Salvando…" className="quiet" disabled={selected === (person.department_id ?? "")}>Salvar vínculo</SubmitButton>
    {state.error && <p role="alert">{state.error}</p>}
  </form>;
}

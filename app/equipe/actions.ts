"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { isTaskId, requireHubOwner } from "../../lib/hub/tasks";

type Result = { error: string };

export async function saveDepartment(id: string | null, _previous: Result, form: FormData): Promise<Result> {
  const { supabase, membership } = await requireHubOwner();
  if (id !== null && !isTaskId(id)) notFound();
  const name = form.get("name");
  const description = form.get("description");
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80 ||
      typeof description !== "string" || description.length > 240) {
    return { error: "Informe um nome e uma descrição de até 240 caracteres." };
  }
  const values = { name: name.trim(), description: description.trim() };
  const result = id === null ?
    await supabase.from("hub_departments").insert({ ...values, organization_id: membership.organization_id }).select("id").single() :
    await supabase.from("hub_departments").update(values).eq("organization_id", membership.organization_id).eq("id", id).select("id").maybeSingle();
  if (result.error?.code === "23505") return { error: "Já existe um setor com esse nome." };
  if (result.error || !result.data) return { error: "Não foi possível salvar o setor." };
  revalidatePath("/equipe");
  revalidatePath("/relatorios");
  redirect("/equipe?status=setor");
}

export async function assignDepartments(user: string, _previous: Result, form: FormData): Promise<Result> {
  const { supabase, membership } = await requireHubOwner();
  if (!isTaskId(user)) notFound();
  const departments = [...new Set(form.getAll("department"))];
  if (!departments.every(isTaskId)) return { error: "Selecione setores válidos." };
  const { error } = await supabase.rpc("hub_assign_departments", {
    p_org: membership.organization_id, p_member: user, p_departments: departments,
  });
  if (error) return { error: "Não foi possível atualizar os setores deste integrante." };
  revalidatePath("/equipe");
  revalidatePath("/relatorios");
  redirect("/equipe?status=integrante");
}

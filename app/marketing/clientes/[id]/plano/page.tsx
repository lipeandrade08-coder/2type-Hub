import Link from "next/link";
import { notFound } from "next/navigation";
import { isTaskId, requireHubOwner, taskDate, type Assignee } from "../../../../../lib/hub/tasks";
import { marketingMonth } from "../../../../../lib/hub/marketing-dates";
import { marketingFormats, type MarketingFormat } from "../../../../../lib/hub/marketing";
import { Workspace } from "../../../../components/workspace";
import { GenerateMonth, RuleForm, type Rule } from "../../../plan-forms";

export const dynamic = "force-dynamic";
type Slot = { rule_id: string; local_day: string; title: string; format: MarketingFormat; publish_at: string; assignee_name: string; outcome: "existing" | "planned" | "inactive" | "deleted" };

export default async function Plan({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string; salvo?: string; geradas?: string }>;
}) {
  const [{ id }, query, { supabase, membership }] = await Promise.all([params, searchParams, requireHubOwner()]);
  if (!isTaskId(id)) notFound();
  const month = marketingMonth(query.mes);
  const [client, rules, team, preview] = await Promise.all([
    supabase.from("hub_marketing_clients").select("name").eq("organization_id", membership.organization_id).eq("id", id).maybeSingle(),
    supabase.from("hub_marketing_rules").select("*").eq("organization_id", membership.organization_id).eq("client_id", id).order("local_time").returns<Rule[]>(),
    supabase.rpc("hub_active_assignees", { p_org: membership.organization_id }),
    supabase.rpc("hub_marketing_month", { p_org: membership.organization_id, p_client: id, p_month: `${month.selected}-01`, p_confirm: false }),
  ]);
  if (client.error) throw new Error("Não foi possível carregar o cliente.");
  if (!client.data) notFound();
  const people = (team.data ?? []) as Assignee[];
  const slots = (preview.data ?? []) as Slot[];
  const planned = slots.filter((slot) => slot.outcome === "planned").length;
  return <Workspace page="marketing" name={membership.display_name} owner>
    <Link className="task-back" href={`/marketing/clientes/${id}`}>Voltar ao cliente</Link>
    <header className="workspace-hero"><div><h1>Plano de publicação</h1><p>{client.data.name} · Dias e horários recorrentes</p></div></header>
    {query.salvo && <p className="notice" role="status">Horário salvo. Conteúdos já na agenda foram preservados.</p>}
    {query.geradas && /^\d+$/.test(query.geradas) && <p className="notice" role="status">{query.geradas === "1" ? "1 nova demanda foi gerada." : `${query.geradas} novas demandas foram geradas.`}</p>}
    <section className="demand-panel task-content marketing-clients">
      <h2>Horários semanais</h2>
      {rules.error || team.error ? <p role="alert">Não foi possível carregar os horários.</p> : <>
        <details><summary>Adicionar dias e horário</summary><RuleForm client={id} team={people} /></details>
        {rules.data?.map((rule) => <details key={rule.id}>
          <summary>{rule.title} · {rule.local_time.slice(0, 5)} · {rule.active ? "Ativo" : "Pausado"}</summary>
          <RuleForm client={id} team={people} rule={rule} />
        </details>)}
      </>}
    </section>
    <section className="demand-panel task-content">
      <h2>Prévia do mês</h2>
      <form action={`/marketing/clientes/${id}/plano`} className="task-form plan-month">
        <label>Mês<input name="mes" type="month" required min="2000-01" max="2099-12" defaultValue={month.selected} /></label>
        <button className="quiet" type="submit">Atualizar prévia</button>
      </form>
      {preview.error ? <p role="alert">Não foi possível calcular a prévia.</p> : !slots.length ?
        <p>Nenhum conteúdo previsto para o mês. Configure um horário ativo para começar.</p> : <>
          <ul className="tasks">{slots.map((slot) => <li className="task" key={`${slot.rule_id}-${slot.local_day}`}>
            <div><strong>{slot.title}</strong><p>{marketingFormats[slot.format]} · {slot.assignee_name}</p></div>
            <div><time dateTime={slot.publish_at}>{taskDate.format(new Date(slot.publish_at))}</time>
              <p>{slot.outcome === "existing" ? "Já na agenda" : slot.outcome === "deleted" ? "Excluída pela gestão" : slot.outcome === "inactive" ? "Responsável inativo" : "A gerar"}</p></div>
          </li>)}</ul>
          <GenerateMonth client={id} month={month.selected} planned={planned} />
        </>}
    </section>
  </Workspace>;
}

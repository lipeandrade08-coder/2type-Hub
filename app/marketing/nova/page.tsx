import { randomUUID } from "node:crypto";
import Link from "next/link";
import { parseTaskDate, requireHubOwner } from "../../../lib/hub/tasks";
import type { MarketingClient } from "../../../lib/hub/marketing";
import { marketingMonth } from "../../../lib/hub/marketing-dates";
import { Workspace } from "../../components/workspace";
import { PostForm } from "../forms";

export const dynamic = "force-dynamic";

export default async function NewPost({ searchParams }: { searchParams: Promise<{ mes?: string; cliente?: string; dia?: string }> }) {
  const [{ supabase, membership }, params] = await Promise.all([requireHubOwner(), searchParams]);
  const [clients, assignees] = await Promise.all([
    supabase.from("hub_marketing_clients").select("id,name,plan").eq("organization_id", membership.organization_id).order("name").returns<MarketingClient[]>(),
    supabase.rpc("hub_active_assignees", { p_org: membership.organization_id }),
  ]);
  const month = marketingMonth(params.mes);
  const client = clients.data?.find((item) => item.id === params.cliente);
  const slotDate = params.dia?.startsWith(month.selected + "-") && parseTaskDate(`${params.dia}T09:00`) ? params.dia : null;
  return (
    <Workspace page="marketing" name={membership.display_name} owner>
      <Link href={`/marketing?mes=${month.selected}`} className="task-back">Voltar à agenda</Link>
      <header className="workspace-hero"><div><h1>Agendar conteúdo</h1><p>Agende uma publicação ou selecione os dias e horários da semana para gerar o mês de uma vez.</p></div></header>
      <div className="demand-panel task-content">
        {clients.error || assignees.error ? <p role="alert" className="notice">Não foi possível carregar os dados do formulário.</p> :
          !clients.data?.length ? <p>Cadastre um cliente na <Link className="task-open" href="/marketing">área de Marketing</Link> para começar.</p> :
          <PostForm id={randomUUID()} version={null} clients={clients.data} assignees={assignees.data ?? []}
            initial={{ month: month.selected, client: client?.id ?? "", format: "", date: slotDate ? `${slotDate}T09:00` : month.selected === month.current ? "" : `${month.selected}-01T09:00` }} />}
      </div>
    </Workspace>
  );
}

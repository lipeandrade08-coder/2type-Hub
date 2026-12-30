import { randomUUID } from "node:crypto";
import Link from "next/link";
import type { MarketingClient } from "../../../../lib/hub/marketing";
import type { DirectoryMember } from "../../../../lib/hub/reports";
import { requireHubOwner } from "../../../../lib/hub/tasks";
import { Workspace } from "../../../components/workspace";
import { CaptureForm } from "../form";

export default async function NewCapture({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  const [{ supabase, membership }, params] = await Promise.all([requireHubOwner(), searchParams]);
  const [clients, people] = await Promise.all([
    supabase.from("hub_marketing_clients").select("id,name,plan").eq("organization_id", membership.organization_id).order("name").returns<MarketingClient[]>(),
    supabase.rpc("hub_team_sectors", { p_org: membership.organization_id }),
  ]);
  const client = clients.data?.find(({ id }) => id === params.cliente)?.id ?? "";
  return <Workspace page="marketing" name={membership.display_name} owner>
    <Link className="task-back" href="/marketing#captacoes">Voltar à agenda</Link>
    <header className="workspace-hero"><div><h1>Agendar captação</h1><p>Reserve o horário e envie as instruções ao responsável.</p></div></header>
    <section className="demand-panel task-content">
      {clients.error || people.error ? <p role="alert">Não foi possível carregar o formulário.</p> :
        !clients.data?.length ? <p>Cadastre um cliente na <Link className="task-open" href="/marketing">área de Marketing</Link> para começar.</p> :
          <CaptureForm id={randomUUID()} clients={clients.data} people={((people.data ?? []) as DirectoryMember[]).filter((person) => person.is_active)}
            initial={{ title: "", brief: "", sector: "", assignee: "", client, start: "", end: "", location: "", meeting: "" }} />}
    </section>
  </Workspace>;
}

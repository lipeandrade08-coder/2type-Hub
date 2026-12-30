import Link from "next/link";
import { ChartNoAxesColumnIncreasing, History, UsersRound } from "lucide-react";
import { redirect } from "next/navigation";
import { getFirstAccessStatus } from "../../lib/hub/first-access";
import { requireHubMembership } from "../../lib/hub/membership";
import { taskCardSelect, type TaskCardDetails } from "../../lib/hub/task-card";
import { Workspace } from "../components/workspace";
import { DemandBoard, type TaskList } from "./demand-board";

export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: {
  searchParams: Promise<{ erro?: string; status?: string }>;
}) {
  const [{ supabase, userId, membership }, { erro, status }] = await Promise.all([
    requireHubMembership(), searchParams,
  ]);
  const owner = membership.role === "owner";

  async function loadTasks(personal: boolean): Promise<TaskList> {
    let query = supabase.from("hub_tasks").select(taskCardSelect)
      .eq("organization_id", membership.organization_id).eq("state", "open")
      .order("due_at").order("id").limit(30);
    if (personal) query = query.eq("assignee_id", userId);
    const { data, error } = await query.returns<TaskCardDetails[]>();
    return { tasks: data ?? [], failed: Boolean(error) };
  }

  const [firstAccess, personal, team, unread] = await Promise.all([
    getFirstAccessStatus(supabase, userId),
    loadTasks(true),
    owner ? loadTasks(false) : null,
    supabase.from("hub_notifications").select("id", { count: "exact", head: true })
      .eq("organization_id", membership.organization_id).eq("recipient_id", userId).is("read_at", null),
  ]);
  if (!firstAccess.seen && !firstAccess.error && erro !== "saida") redirect("/primeiro-acesso");

  // One request-time snapshot keeps deadline labels consistent across both views.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  return (
    <Workspace page="dashboard" name={membership.display_name} owner={owner} unread={unread.count ?? 0}>
      {status === "senha-salva" && <p role="status" className="notice">Senha alterada.</p>}
      {erro === "saida" && <p role="alert" className="notice">Não foi possível encerrar a sessão. Tente novamente.</p>}
      <nav className="mobile-history report-shortcuts" aria-label="Acompanhamento">
        <Link href="/historico"><History size={16} aria-hidden="true" /> Histórico</Link>
        <Link href="/relatorios"><ChartNoAxesColumnIncreasing size={16} aria-hidden="true" /> Relatórios</Link>
        {owner && <Link href="/equipe"><UsersRound size={16} aria-hidden="true" /> Equipe e setores</Link>}
      </nav>
      <DemandBoard personal={personal} team={team} now={now} />
    </Workspace>
  );
}

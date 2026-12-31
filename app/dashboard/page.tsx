import Link from "next/link";
import { Suspense, type ComponentProps } from "react";
import { CalendarCheck, ChartNoAxesColumnIncreasing, History, UsersRound } from "lucide-react";
import { redirect } from "next/navigation";
import { getFirstAccessStatus } from "../../lib/hub/first-access";
import { requireHubIdentity, requireHubMembership } from "../../lib/hub/membership";
import { taskCardSelect, type TaskCardDetails } from "../../lib/hub/task-card";
import { Workspace } from "../components/workspace";
import { DemandBoard, type TaskSummary } from "./demand-board";

export const dynamic = "force-dynamic";

type Session = Awaited<ReturnType<typeof requireHubMembership>>;

async function loadBoard({ supabase, userId, membership }: Session): Promise<ComponentProps<typeof DemandBoard>> {
  const openTasks = (columns: string) => supabase.from("hub_tasks").select(columns)
    .eq("organization_id", membership.organization_id).eq("state", "open")
    .order("due_at").order("id").limit(30);

  const [personal, team] = await Promise.all([
    openTasks(taskCardSelect).eq("assignee_id", userId).returns<TaskCardDetails[]>(),
    membership.role === "owner" ?
      openTasks("id,title,due_at,started_at").returns<TaskSummary[]>() : null,
  ]);
  return {
    personal: { tasks: personal.data ?? [], failed: Boolean(personal.error) },
    team: team ? { tasks: team.data ?? [], failed: Boolean(team.error) } : null,
    now: Date.now(),
  };
}

async function DashboardBoard({ board }: { board: ReturnType<typeof loadBoard> }) {
  const props = await board;
  return <DemandBoard {...props} />;
}

export default async function Dashboard({ searchParams }: {
  searchParams: Promise<{ erro?: string; status?: string }>;
}) {
  // Both reads use the same request-scoped, verified session.
  const firstAccessCheck = requireHubIdentity().then(({ supabase, userId }) => getFirstAccessStatus(supabase, userId));
  const [session, firstAccess, { erro, status }] = await Promise.all([requireHubMembership(), firstAccessCheck, searchParams]);
  if (!firstAccess.seen && !firstAccess.error && erro !== "saida") redirect("/primeiro-acesso");
  const { supabase, userId, membership } = session;
  const owner = membership.role === "owner";
  const board = loadBoard(session);
  const unread = Promise.resolve(supabase.from("hub_notifications").select("id", { count: "exact", head: true })
    .eq("organization_id", membership.organization_id).eq("recipient_id", userId).is("read_at", null))
    .then(({ count }) => count ?? 0);

  return (
    <Workspace page="dashboard" name={membership.display_name} owner={owner} unread={unread}>
      {status === "senha-salva" && <p role="status" className="notice">Senha alterada.</p>}
      {erro === "saida" && <p role="alert" className="notice">Não foi possível encerrar a sessão. Tente novamente.</p>}
      <nav className="mobile-history report-shortcuts" aria-label="Acompanhamento">
        <Link href="/hoje"><CalendarCheck size={16} aria-hidden="true" /> Hoje</Link>
        <Link href="/historico"><History size={16} aria-hidden="true" /> Histórico</Link>
        <Link href="/relatorios"><ChartNoAxesColumnIncreasing size={16} aria-hidden="true" /> Relatórios</Link>
        {owner && <Link href="/equipe"><UsersRound size={16} aria-hidden="true" /> Equipe e setores</Link>}
      </nav>
      <Suspense fallback={<div className="demand-panel task-content dashboard-loading" role="status">Carregando demandas…</div>}>
        <DashboardBoard board={board} />
      </Suspense>
    </Workspace>
  );
}

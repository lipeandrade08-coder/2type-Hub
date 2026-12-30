import Link from "next/link";
import { Bell } from "lucide-react";
import { requireHubMembership } from "../../lib/hub/membership";
import { taskDate } from "../../lib/hub/tasks";
import { taskCardSelect, type TaskCardDetails } from "../../lib/hub/task-card";
import { DemandCard } from "../components/demand-card";
import { Workspace } from "../components/workspace";
import { SubmitButton } from "../components/submit-button";
import { markAllNoticesRead, markNoticeRead } from "./actions";

export const dynamic = "force-dynamic";
type Notice = { id: string; kind: string; task_id: string; task_title: string; created_at: string; read_at: string | null; task: TaskCardDetails | null };
const labels: Record<string, string> = { assigned: "Nova atribuição", updated: "Tarefa atualizada", reminder: "Lembrete", canceled: "Tarefa cancelada", due_soon: "Prazo próximo", overdue: "Prazo vencido" };

export default async function Notices({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const [{ supabase, membership, userId }, { erro }] = await Promise.all([requireHubMembership(), searchParams]);
  const { data, error } = await supabase.from("hub_notifications")
    .select(`id,kind,task_id,task_title,created_at,read_at,task:hub_tasks!hub_notifications_task_id_fkey(${taskCardSelect})`).eq("organization_id", membership.organization_id)
    .eq("recipient_id", userId).order("created_at", { ascending: false }).order("id").limit(60).returns<Notice[]>();
  const unread = data?.some((notice) => !notice.read_at);

  return (
    <Workspace page="notices" name={membership.display_name} owner={membership.role === "owner"}>
      <header className="workspace-hero"><div><h1>Notificações</h1><p>Atribuições, lembretes e prazos da sua equipe.</p></div></header>
      <Link href="/perfil#push-settings" className="task-back">Configurar avisos no celular</Link>
      {erro && <p role="alert" className="notice">Não foi possível marcar os avisos como lidos.</p>}
      <section className="demand-panel" aria-labelledby="received-title">
        <div className="demand-panel-header">
          <h2 id="received-title">Avisos recebidos</h2>
          {unread && <form action={markAllNoticesRead}>
            <SubmitButton className="quiet" pendingLabel="Marcando…">Marcar todos como lidos</SubmitButton>
          </form>}
        </div>
        {error ? <p className="task" role="alert">Não foi possível carregar os avisos.</p> :
          !data?.length ? <div className="demand-empty"><div className="empty-icon"><Bell aria-hidden="true" /></div><p>Você ainda não tem avisos.</p></div> :
          <ul className="tasks">
            {data.map((notice) => (
              <li className={notice.kind === "assigned" && notice.task ? "notice-with-card" : "task"} key={notice.id}>
                <div>
                  <p>{labels[notice.kind]}{!notice.read_at && " · Não lida"}</p>
                  {notice.kind === "assigned" && notice.task ? <DemandCard task={notice.task} /> :
                    notice.task ? <Link className="task-open" href={`/tarefas/${notice.task_id}`}>{notice.task_title}</Link> :
                      <strong>{notice.task_title}</strong>}
                </div>
                <div className="task-due">
                  <time dateTime={notice.created_at}>{taskDate.format(new Date(notice.created_at))}</time>
                  {!notice.read_at && <form action={markNoticeRead.bind(null, notice.id)}>
                    <SubmitButton className="quiet" pendingLabel="Marcando…">Marcar como lida</SubmitButton>
                  </form>}
                </div>
              </li>
            ))}
          </ul>}
      </section>
    </Workspace>
  );
}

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
const pageSize = 20;
const labels: Record<string, string> = { assigned: "Nova atribuição", updated: "Tarefa atualizada", reminder: "Lembrete", canceled: "Tarefa cancelada", due_soon: "Prazo próximo", overdue: "Prazo vencido", review_requested: "Versão para revisar", changes_requested: "Ajustes solicitados", publication_ready: "Versão aprovada para publicar" };

export default async function Notices({ searchParams }: { searchParams: Promise<{ erro?: string; pagina?: string }> }) {
  const [{ supabase, membership, userId }, { erro, pagina }] = await Promise.all([requireHubMembership(), searchParams]);
  const page = pagina && /^\d{1,6}$/.test(pagina) ? Math.max(1, Number(pagina)) : 1;
  const start = (page - 1) * pageSize;
  const { data, error } = await supabase.from("hub_notifications")
    .select(`id,kind,task_id,task_title,created_at,read_at,task:hub_tasks!hub_notifications_task_id_fkey(${taskCardSelect})`).eq("organization_id", membership.organization_id)
    .eq("recipient_id", userId).order("created_at", { ascending: false }).order("id").range(start, start + pageSize).returns<Notice[]>();
  const notices = data?.slice(0, pageSize) ?? [];
  const unread = notices.some((notice) => !notice.read_at);

  return (
    <Workspace page="notices" name={membership.display_name} owner={membership.role === "owner"}>
      <header className="workspace-hero"><div><h1>Notificações</h1><p>Atribuições, lembretes e prazos da sua equipe.</p></div></header>
      <Link href="/perfil#push-settings" className="task-back">Configurar avisos no celular</Link>
      {erro && <p role="alert" className="notice">Não foi possível marcar os avisos como lidos.</p>}
      <section className="demand-panel" aria-labelledby="received-title">
        <div className="demand-panel-header">
          <h2 id="received-title">Avisos recebidos</h2>
          {unread && <form action={markAllNoticesRead.bind(null, page)}>
            <SubmitButton className="quiet" pendingLabel="Marcando…">Marcar todos como lidos</SubmitButton>
          </form>}
        </div>
        {error ? <p className="task" role="alert">Não foi possível carregar os avisos.</p> :
          !notices.length ? <div className="demand-empty"><div className="empty-icon"><Bell aria-hidden="true" /></div><p>Você ainda não tem avisos.</p></div> :
          <ul className="tasks">
            {notices.map((notice) => (
              <li className={notice.kind === "assigned" && notice.task ? "notice-with-card" : "task"} key={notice.id}>
                <div>
                  <p>{labels[notice.kind]}{!notice.read_at && " · Não lida"}</p>
                  {notice.kind === "assigned" && notice.task ? <DemandCard task={notice.task} /> :
                    notice.task ? <Link className="task-open" href={`/tarefas/${notice.task_id}`}>{notice.task_title}</Link> :
                      <strong>{notice.task_title}</strong>}
                </div>
                <div className="task-due">
                  <time dateTime={notice.created_at}>{taskDate.format(new Date(notice.created_at))}</time>
                  {!notice.read_at && <form action={markNoticeRead.bind(null, notice.id, page)}>
                    <SubmitButton className="quiet" pendingLabel="Marcando…">Marcar como lida</SubmitButton>
                  </form>}
                </div>
              </li>
            ))}
          </ul>}
      </section>
      {(page > 1 || (data?.length ?? 0) > pageSize) && <nav className="demand-switch list-pagination" aria-label="Páginas de notificações">
        {page > 1 && <Link href={page === 2 ? "/notificacoes" : `/notificacoes?pagina=${page - 1}`}>Mais recentes</Link>}
        {(data?.length ?? 0) > pageSize && <Link href={`/notificacoes?pagina=${page + 1}`}>Avisos anteriores</Link>}
      </nav>}
    </Workspace>
  );
}

import { Bell, CalendarDays, CalendarCheck, ChartNoAxesColumnIncreasing, History, LayoutGrid, MessageCircle, UserRound, UsersRound } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { WorkspaceLink } from "./workspace-link";
import { SignoutForm } from "./signout-form";
import { MobileNav } from "./mobile-nav";

export function Workspace({ page, name, owner, unread, children }: {
  page: "dashboard" | "profile" | "notices" | "history" | "marketing" | "chat" | "team" | "reports" | "today" | "bottlenecks";
  unread?: Promise<number>;
  name: string;
  owner: boolean;
  children: ReactNode;
}) {
  const initial = name.trim().charAt(0).toLocaleUpperCase("pt-BR");

  return (
    <div className="workspace">
      <aside className="workspace-sidebar">
        <nav className="workspace-nav" aria-label="Navegação do Hub">
          {page === "today" ?
            <span className="workspace-link active" aria-current="page"><CalendarCheck size={18} aria-hidden="true" /> Hoje</span> :
            <WorkspaceLink href="/hoje"><CalendarCheck size={18} aria-hidden="true" /> Hoje</WorkspaceLink>}
          {page === "dashboard" ?
            <span className="workspace-link active" aria-current="page"><LayoutGrid size={18} aria-hidden="true" /> Painel</span> :
            <WorkspaceLink href="/dashboard"><LayoutGrid size={18} aria-hidden="true" /> Painel</WorkspaceLink>}
          {page === "history" ?
            <span className="workspace-link active" aria-current="page"><History size={18} aria-hidden="true" /> Histórico</span> :
            <WorkspaceLink href="/historico"><History size={18} aria-hidden="true" /> Histórico</WorkspaceLink>}
          {page === "reports" ?
            <span className="workspace-link active" aria-current="page"><ChartNoAxesColumnIncreasing size={18} aria-hidden="true" /> Relatórios</span> :
            <WorkspaceLink href="/relatorios"><ChartNoAxesColumnIncreasing size={18} aria-hidden="true" /> Relatórios</WorkspaceLink>}
          {owner && (page === "bottlenecks" ?
            <span className="workspace-link active" aria-current="page"><ChartNoAxesColumnIncreasing size={18} aria-hidden="true" /> Gargalos</span> :
            <WorkspaceLink href="/gargalos"><ChartNoAxesColumnIncreasing size={18} aria-hidden="true" /> Gargalos</WorkspaceLink>)}
          {owner && (page === "team" ?
            <span className="workspace-link active" aria-current="page"><UsersRound size={18} aria-hidden="true" /> Equipe e setores</span> :
            <WorkspaceLink href="/equipe"><UsersRound size={18} aria-hidden="true" /> Equipe e setores</WorkspaceLink>)}
          {page === "marketing" ?
            <span className="workspace-link active" aria-current="page"><CalendarDays size={18} aria-hidden="true" /> Marketing</span> :
            <WorkspaceLink href="/marketing"><CalendarDays size={18} aria-hidden="true" /> Marketing</WorkspaceLink>}
          {page === "chat" ?
            <span className="workspace-link active" aria-current="page"><MessageCircle size={18} aria-hidden="true" /> Conversas</span> :
            <WorkspaceLink href="/conversas"><MessageCircle size={18} aria-hidden="true" /> Conversas</WorkspaceLink>}
          {page === "notices" ?
            <span className="workspace-link active" aria-current="page"><Bell size={18} aria-hidden="true" /> Notificações</span> :
            <WorkspaceLink href="/notificacoes"><Bell size={18} aria-hidden="true" /> Notificações
              {unread && <Suspense fallback={null}><UnreadBadge unread={unread} /></Suspense>}
            </WorkspaceLink>}
          {page === "profile" ?
            <span className="workspace-link active" aria-current="page"><UserRound size={18} aria-hidden="true" /> Meu perfil</span> :
            <WorkspaceLink href="/perfil"><UserRound size={18} aria-hidden="true" /> Meu perfil</WorkspaceLink>}
        </nav>
        <div className="workspace-account" title={name}>
          <span className="account-avatar" aria-hidden="true">{initial}</span>
          <div className="account-label"><strong>{name}</strong><span>{owner ? "Gestão" : "Colaboração"}</span></div>
          <SignoutForm />
        </div>
      </aside>
      <div className="workspace-content">{children}</div>
      <MobileNav page={page} badge={unread && <Suspense fallback={null}><UnreadBadge unread={unread} mobile /></Suspense>} />
    </div>
  );
}


async function UnreadBadge({ unread, mobile = false }: { unread: Promise<number>; mobile?: boolean }) {
  const count = await unread;
  if (!count) return null;
  return mobile ? <span className="mobile-unread" aria-label={`${count} avisos não lidos`} /> :
    <span className="unread-badge" aria-label={`${count} não lidas`}>{count}</span>;
}

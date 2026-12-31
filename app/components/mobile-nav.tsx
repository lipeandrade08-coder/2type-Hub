import type { ReactNode } from "react";
import { WorkspaceLink } from "./workspace-link";
import { Bell, CalendarDays, LayoutGrid, MessageCircle, UserRound } from "lucide-react";

const destinations = [
  { page: "dashboard", url: "/dashboard", label: "Início", Icon: LayoutGrid },
  { page: "marketing", url: "/marketing", label: "Marketing", Icon: CalendarDays },
  { page: "chat", url: "/conversas", label: "Conversas", Icon: MessageCircle },
  { page: "notices", url: "/notificacoes", label: "Avisos", Icon: Bell },
  { page: "profile", url: "/perfil", label: "Perfil", Icon: UserRound },
] as const;

export function MobileNav({ page, badge }: { page: string; badge: ReactNode }) {
  return <nav className="mobile-nav" aria-label="Navegação principal">
    {destinations.map(({ page: key, url, label, Icon }) => (
      <WorkspaceLink className="mobile-nav-item" key={key} href={url} active={page === key}>
        <span className="mobile-icon"><Icon size={20} aria-hidden="true" />
          {key === "notices" && badge}
        </span>
        <span>{label}</span>
      </WorkspaceLink>
    ))}
  </nav>;
}

import Link from "next/link";
import { Bell, CalendarDays, LayoutGrid, MessageCircle, UserRound } from "lucide-react";

const destinations = [
  { page: "dashboard", url: "/dashboard", label: "Início", Icon: LayoutGrid },
  { page: "marketing", url: "/marketing", label: "Marketing", Icon: CalendarDays },
  { page: "chat", url: "/conversas", label: "Conversas", Icon: MessageCircle },
  { page: "notices", url: "/notificacoes", label: "Avisos", Icon: Bell },
  { page: "profile", url: "/perfil", label: "Perfil", Icon: UserRound },
] as const;

export function MobileNav({ page, unread }: { page: string; unread: number }) {
  return <nav className="mobile-nav" aria-label="Navegação principal">
    {destinations.map(({ page: key, url, label, Icon }) => (
      <Link className="mobile-nav-item" key={key} href={url} aria-current={page === key ? "page" : undefined}>
        <span className="mobile-icon"><Icon size={20} aria-hidden="true" />
          {key === "notices" && unread > 0 && <span className="mobile-unread" aria-label={`${unread} avisos não lidos`} />}
        </span>
        <span>{label}</span>
      </Link>
    ))}
  </nav>;
}

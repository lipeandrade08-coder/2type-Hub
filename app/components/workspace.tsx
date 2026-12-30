import { LayoutGrid, LogOut, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { signOut } from "../login/actions";
import { WorkspaceLink } from "./workspace-link";
import { SubmitButton } from "./submit-button";

export function Workspace({ page, name, owner, children }: {
  page: "dashboard" | "profile";
  name: string;
  owner: boolean;
  children: ReactNode;
}) {
  const initial = name.trim().charAt(0).toLocaleUpperCase("pt-BR");

  return (
    <div className="workspace">
      <aside className="workspace-sidebar">
        <nav className="workspace-nav" aria-label="Navegação do Hub">
          {page === "dashboard" ?
            <span className="workspace-link active" aria-current="page"><LayoutGrid size={18} aria-hidden="true" /> Painel</span> :
            <WorkspaceLink href="/dashboard" prefetch><LayoutGrid size={18} aria-hidden="true" /> Painel</WorkspaceLink>}
          {page === "profile" ?
            <span className="workspace-link active" aria-current="page"><UserRound size={18} aria-hidden="true" /> Meu perfil</span> :
            <WorkspaceLink href="/perfil" prefetch><UserRound size={18} aria-hidden="true" /> Meu perfil</WorkspaceLink>}
        </nav>
        <div className="workspace-account" title={name}>
          <span className="account-avatar" aria-hidden="true">{initial}</span>
          <div className="account-label"><strong>{name}</strong><span>{owner ? "Gestão" : "Colaboração"}</span></div>
          <form action={signOut}>
            <SubmitButton className="quiet signout" pendingLabel="Saindo…" aria-label="Sair" title="Sair">
              <LogOut size={17} aria-hidden="true" />
            </SubmitButton>
          </form>
        </div>
      </aside>
      <div className="workspace-content">{children}</div>
    </div>
  );
}

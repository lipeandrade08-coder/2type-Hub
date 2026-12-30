import { Workspace } from "../components/workspace";
import { WorkspaceLink } from "../components/workspace-link";
import { requireHubMembership } from "../../lib/hub/membership";
import { ContactForm } from "./contact-form";
import { IdentityForm } from "./identity-form";
import { PushSettings } from "./push-settings";

export const dynamic = "force-dynamic";

export default async function Profile() {
  const { supabase, membership, userId, loginEmail } = await requireHubMembership();
  const { data: preferences, error } = await supabase.from("hub_contact_preferences")
    .select("recovery_email, notification_email, bio, avatar").eq("user_id", userId).maybeSingle();

  return (
    <Workspace page="profile" name={membership.display_name} owner={membership.role === "owner"}>
      <section aria-labelledby="profile-title">
        <header className="workspace-hero profile-hero">
          <div><h1 id="profile-title">Meu perfil</h1><p>Gerencie os contatos e a senha da sua conta.</p></div>
          <WorkspaceLink href="/primeiro-acesso">Alterar senha</WorkspaceLink>
        </header>
        {loginEmail && <p className="profile-email">E-mail de login <strong>{loginEmail}</strong></p>}
        <div className="profile-card">
          <h2>Apresentação</h2>
          {error ? <p role="alert">Não foi possível carregar seu perfil.</p> :
            <IdentityForm initialName={membership.display_name} initialBio={preferences?.bio ?? ""} avatar={preferences?.avatar ?? null} />}
        </div>
        <div className="profile-card">
          <h2>Meus contatos</h2>
          {error ? <p role="alert" className="notice">Não foi possível carregar seus contatos. Recarregue a página para tentar novamente.</p> :
            <ContactForm initialRecovery={preferences?.recovery_email ?? ""}
              initialNotification={preferences?.notification_email ?? ""} />}
        </div>
        <PushSettings />
      </section>
    </Workspace>
  );
}

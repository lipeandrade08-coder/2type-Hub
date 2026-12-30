import Link from "next/link";
import { requireHubMembership } from "../../lib/hub/membership";
import { ContactForm } from "./contact-form";

export const dynamic = "force-dynamic";

export default async function Profile() {
  const { supabase, membership, userId, loginEmail } = await requireHubMembership();
  const { data: preferences, error } = await supabase.from("hub_contact_preferences")
    .select("recovery_email, notification_email").eq("user_id", userId).maybeSingle();

  return (
    <section className="agenda" aria-labelledby="profile-title">
      <nav className="filters" aria-label="Navegação do Hub">
        <Link href="/dashboard">Painel</Link>
        <Link href="/perfil" aria-current="page">Meu perfil</Link>
        <Link href="/primeiro-acesso">Alterar senha</Link>
      </nav>
      <h1 id="profile-title">Meu perfil</h1>
      <p>{membership.display_name}</p>
      {loginEmail && <p className="profile-email">E-mail de login <strong>{loginEmail}</strong></p>}
      <div className="profile-card">
        <h2>Meus contatos</h2>
        {error ? <p role="alert" className="notice">Não foi possível carregar seus contatos. Recarregue a página para tentar novamente.</p> :
          <ContactForm initialRecovery={preferences?.recovery_email ?? ""}
            initialNotification={preferences?.notification_email ?? ""} />}
      </div>
    </section>
  );
}

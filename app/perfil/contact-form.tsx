"use client";

import { useActionState, useState } from "react";
import { saveContactPreferences, type SaveContactResult } from "./actions";

export function ContactForm({ initialRecovery, initialNotification }: {
  initialRecovery: string;
  initialNotification: string;
}) {
  const [recovery, setRecovery] = useState(initialRecovery);
  const [notification, setNotification] = useState(initialNotification);
  const [edited, setEdited] = useState(false);
  const [result, action, pending] = useActionState<SaveContactResult, FormData>(saveContactPreferences, { status: "idle" });

  return (
    <form className="contact-form" action={action} onSubmit={() => setEdited(false)}>
      <label htmlFor="recovery-email">
        E-mail de recuperação
        <input id="recovery-email" type="email" name="recovery_email" maxLength={254}
          aria-describedby="recovery-hint" value={recovery}
          onChange={(event) => { setRecovery(event.target.value); setEdited(true); }} />
      </label>
      <p id="recovery-hint">A recuperação por este endereço será liberada após a confirmação do e-mail.</p>

      <label htmlFor="notification-email">
        E-mail de notificações
        <input id="notification-email" type="email" name="notification_email" maxLength={254}
          aria-describedby="notification-hint" value={notification}
          onChange={(event) => { setNotification(event.target.value); setEdited(true); }} />
      </label>
      <p id="notification-hint">O envio de avisos por e-mail ainda está desativado.</p>

      <button type="submit" disabled={pending}>{pending ? "Salvando…" : "Salvar contatos"}</button>
      {!pending && !edited && result.status === "saved" && <p role="status">Contatos salvos.</p>}
      {!pending && !edited && result.status === "invalid" && <p role="alert">Confira os endereços informados.</p>}
      {!pending && !edited && result.status === "error" && <p role="alert">Não foi possível salvar os contatos. Tente novamente.</p>}
    </form>
  );
}

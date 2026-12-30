"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SubmitButton } from "../components/submit-button";
import { sendMessage } from "./actions";

export function ThreadRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) router.refresh();
    };
    const timer = window.setInterval(refresh, 12000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [router]);
  return null;
}

export function Composer({ thread, firstId }: { thread: string; firstId: string }) {
  const [draft, setDraft] = useState({ body: "", id: firstId });
  const [result, action, pending] = useActionState(sendMessage.bind(null, thread, draft.id), { error: "", sent: "" });
  const sent = result.sent === draft.id;
  return <form action={action} className="task-form chat-composer">
    <label>Mensagem<textarea name="message" rows={2} maxLength={2000} required readOnly={pending}
      placeholder="Escreva sua dúvida ou deixe um recado"
      value={sent ? "" : draft.body}
      onChange={(e) => setDraft({ body: e.target.value, id: sent ? crypto.randomUUID() : draft.id })} /></label>
    <SubmitButton pendingLabel="Enviando…" disabled={sent || !draft.body.trim()}>Enviar mensagem</SubmitButton>
    {result.error && <p role="alert">{result.error}</p>}
    {sent && <p role="status" className="form-hint">Mensagem enviada.</p>}
  </form>;
}

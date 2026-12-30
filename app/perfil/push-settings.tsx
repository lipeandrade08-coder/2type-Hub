"use client";

import { useEffect, useState } from "react";

function toKey(value: string) {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function storeDevice(subscription: PushSubscription, enabled: boolean) {
  const { endpoint, keys } = subscription.toJSON();
  const response = await fetch("/api/push", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth, enabled }),
  });
  if (!response.ok) throw new Error("device change failed");
}

export function PushSettings() {
  const [key, setKey] = useState<string | null>(null);
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!supported) return;
    let active = true;
    Promise.all([
      fetch("/api/push", { cache: "no-store" }).then((r) => r.json()),
      navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()),
    ]).then(([config, subscription]) => {
      if (active) {
        setAvailable(true);
        setKey(typeof config.key === "string" ? config.key : null);
        setEnabled(Boolean(subscription));
      }
    }).catch(() => { if (active) setMessage("Não foi possível verificar os avisos deste aparelho."); });
    return () => { active = false; };
  }, []);

  async function change() {
    if (pending || (!key && !enabled)) return;
    setPending(true);
    setMessage("");
    try {
      if (enabled) {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          await storeDevice(subscription, false);
          await subscription.unsubscribe();
        }
        setEnabled(false);
        setMessage("Avisos desativados neste aparelho.");
      } else if (key) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setMessage("Permita as notificações nas configurações do navegador para receber avisos.");
          return;
        }
        await navigator.serviceWorker.register("/hub-sw.js", { scope: "/" });
        const registration = await navigator.serviceWorker.ready;
        const existing = await registration.pushManager.getSubscription();
        const subscription = existing ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) });
        try { await storeDevice(subscription, true); } catch (error) {
          if (!existing) await subscription.unsubscribe();
          throw error;
        }
        setEnabled(true);
        setMessage("Avisos ativados neste aparelho.");
      }
    } catch {
      setMessage("Não foi possível atualizar os avisos. Tente novamente neste aparelho.");
    } finally { setPending(false); }
  }

  return <section className="profile-card" aria-labelledby="push-settings">
    <h2 id="push-settings">Avisos no celular</h2>
    <p>Receba avisos de novas demandas, prazos próximos e tarefas em atraso.</p>
    <p className="form-hint">No iPhone, adicione o Hub à Tela de Início e abra pelo ícone antes de ativar.</p>
    {!available ? <p className="form-hint">A disponibilidade depende do aparelho e do navegador.</p> :
      !key && !enabled ? <p className="form-hint">O serviço de avisos ainda está sendo preparado.</p> :
      <button className="push-button" type="button" disabled={pending} onClick={change}>
        {pending ? "Atualizando…" : enabled ? "Desativar neste aparelho" : "Ativar neste aparelho"}
      </button>}
    {message && <p role="status">{message}</p>}
  </section>;
}

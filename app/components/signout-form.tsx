"use client";

import { LogOut } from "lucide-react";
import { signOut } from "../login/actions";
import { SubmitButton } from "./submit-button";

export function SignoutForm() {
  async function leave() {
    if ("serviceWorker" in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          const response = await fetch("/api/push", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: subscription.endpoint, enabled: false }),
          });
          if (response.ok) await subscription.unsubscribe();
        }
      } catch {
        // A temporarily unavailable push service must not prevent logout.
      }
    }
    await signOut();
  }
  return <form action={leave}>
    <SubmitButton className="quiet signout" pendingLabel="Saindo…" aria-label="Sair" title="Sair">
      <LogOut size={17} aria-hidden="true" />
    </SubmitButton>
  </form>;
}

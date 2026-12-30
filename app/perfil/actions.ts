"use server";

import { requireHubMembership } from "../../lib/hub/membership";

function optionalEmail(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return undefined;
  const email = value.trim();
  if (!email) return null;
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) ? email : undefined;
}

export type SaveContactResult = { status: "idle" | "saved" | "invalid" | "error" };

export async function saveContactPreferences(
  _previous: SaveContactResult,
  formData: FormData,
): Promise<SaveContactResult> {
  const { supabase, userId } = await requireHubMembership();
  const recoveryEmail = optionalEmail(formData.get("recovery_email"));
  const notificationEmail = optionalEmail(formData.get("notification_email"));
  if (recoveryEmail === undefined || notificationEmail === undefined) return { status: "invalid" };

  const { error } = await supabase.from("hub_contact_preferences").upsert({
    user_id: userId,
    recovery_email: recoveryEmail,
    notification_email: notificationEmail,
  }, { onConflict: "user_id" });
  return { status: error ? "error" : "saved" };
}

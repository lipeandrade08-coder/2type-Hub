"use server";

import { redirect } from "next/navigation";
import { requireHubMembership } from "../../lib/hub/membership";
import { markFirstAccessSeen } from "../../lib/hub/first-access";

export async function continueToDashboard() {
  const { supabase, userId } = await requireHubMembership();
  if (!await markFirstAccessSeen(supabase, userId)) redirect("/primeiro-acesso?erro=preferencia");
  redirect("/dashboard");
}

export async function changePassword(formData: FormData) {
  const { supabase, userId, loginEmail } = await requireHubMembership();
  const current = formData.get("current_password");
  const password = formData.get("new_password");
  const confirmation = formData.get("confirm_password");

  if (typeof current !== "string" || !current || current.length > 256 ||
      typeof password !== "string" || password.length < 12 ||
      new TextEncoder().encode(password).length > 72) redirect("/primeiro-acesso?erro=formato");
  if (password !== confirmation) redirect("/primeiro-acesso?erro=confirmacao");
  if (password === current) redirect("/primeiro-acesso?erro=igual");

  if (!loginEmail) redirect("/primeiro-acesso?erro=senha");

  const { data: signedIn, error: signInError } = await supabase.auth.signInWithPassword({
    email: loginEmail,
    password: current,
  });
  if (signInError || signedIn.user?.id !== userId) redirect("/primeiro-acesso?erro=atual");

  const { error } = await supabase.auth.updateUser({ password, current_password: current });
  if (error) {
    if (error.code === "same_password") redirect("/primeiro-acesso?erro=igual");
    if (error.code === "weak_password") redirect("/primeiro-acesso?erro=fraca");
    if (error.code === "reauthentication_needed" || error.code === "session_not_found") {
      redirect("/login?erro=sessao");
    }
    redirect("/primeiro-acesso?erro=senha");
  }

  if (!await markFirstAccessSeen(supabase, userId)) redirect("/primeiro-acesso?status=senha-salva");
  redirect("/dashboard?status=senha-salva");
}

export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (url || key) return url && key ? { url, key } : null;

  if (process.env.VERCEL_ENV !== "production" ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL !== "2type-hub.vercel.app") return null;

  // This project uses a publishable key. User access is enforced by the Hub's RLS policies.
  return {
    url: "https://hulthncrbuyqedvdkynv.supabase.co",
    key: "sb_publishable_z3hcS5yCr7OCJ9KP_Dmofw_n2JWaOyo",
  };
}

export function getHubCookieOptions(url: string) {
  return { name: "2type-hub-auth", httpOnly: true, sameSite: "lax" as const, secure: new URL(url).protocol === "https:" };
}

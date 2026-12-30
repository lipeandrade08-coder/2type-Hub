import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export async function createClient() {
  const config = getSupabaseConfig();
  if (!config) return null;

  const cookieStore = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: { name: "2type-hub-auth", httpOnly: true, sameSite: "lax", secure: new URL(config.url).protocol === "https:" },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(entries) {
        try {
          for (const { name, value, options } of entries) cookieStore.set(name, value, options);
        } catch (error) {
          // Server Components can read cookies. The proxy persists session refreshes.
          if (!(error instanceof Error) || !error.message.startsWith("Cookies can only be modified")) throw error;
        }
      },
    },
  });
}

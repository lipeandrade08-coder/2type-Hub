import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getHubCookieOptions, getSupabaseConfig } from "./config";

export async function createClient() {
  const config = getSupabaseConfig();
  if (!config) return null;

  const cookieStore = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: getHubCookieOptions(config.url),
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

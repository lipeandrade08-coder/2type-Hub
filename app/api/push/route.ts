import { createClient } from "../../../lib/supabase/server";

async function pushSession() {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) return null;
  const member = await supabase.from("hub_memberships").select("organization_id,hub_organizations!inner(id)")
    .eq("user_id", userId).eq("is_active", true).limit(2);
  if (member.error || member.data?.length !== 1) return null;
  return { supabase, organizationId: member.data[0].organization_id };
}

export async function GET() {
  const session = await pushSession();
  if (!session) return Response.json({ error: "Entre no Hub primeiro." }, { status: 401 });
  const { data, error } = await session.supabase.rpc("hub_public_push_key");
  return Response.json({ key: error ? null : data }, { headers: { "Cache-Control": "private, no-store" } });
}

const providers = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com)\/[^\s]+$/;
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "Solicitação inválida." }, { status: 403 });
  }
  const session = await pushSession();
  if (!session) return Response.json({ error: "Entre no Hub primeiro." }, { status: 401 });
  let input;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return Response.json({ error: "Solicitação muito grande." }, { status: 413 });
    input = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Solicitação inválida." }, { status: 400 });
  }
  const { endpoint, p256dh, auth, enabled } = input ?? {};
  if (typeof endpoint !== "string" || endpoint.length > 2048 || !providers.test(endpoint) ||
      typeof enabled !== "boolean" ||
      (enabled && (typeof p256dh !== "string" || !/^[A-Za-z0-9_-]{87}$/.test(p256dh) ||
        typeof auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(auth)))) {
    return Response.json({ error: "Este navegador não forneceu uma inscrição compatível." }, { status: 400 });
  }
  const { data, error } = await session.supabase.rpc("hub_set_push_device", {
    p_org: session.organizationId, p_endpoint: endpoint,
    p_p256dh: enabled ? p256dh : null, p_auth: enabled ? auth : null, p_enabled: enabled,
  });
  if (!data || error) return Response.json({ error: "Não foi possível atualizar os avisos neste aparelho." }, { status: 409 });
  return Response.json({ ok: true });
}

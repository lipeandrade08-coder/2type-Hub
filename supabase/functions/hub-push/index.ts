import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import webPush from "npm:web-push@3.6.7";

const endpointHosts = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com)$/;
function allowedEndpoint(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && endpointHosts.test(url.hostname);
  } catch { return false; }
}

const messages: Record<string, string> = {
  assigned: "Você recebeu uma nova demanda.",
  updated: "Uma demanda sua foi atualizada.",
  reminder: "A gestão enviou um lembrete de demanda.",
  canceled: "Uma demanda sua foi cancelada.",
  due_soon: "Uma demanda sua vence em até duas horas.",
  overdue: "Uma demanda sua está em atraso.",
};

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const secret = request.headers.get("x-hub-worker");
  if (!secret || !/^[0-9a-f-]{72}$/i.test(secret)) return new Response(null, { status: 401 });
  const url = Deno.env.get("SUPABASE_URL");
  const roleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !roleKey) return new Response(null, { status: 503 });
  const admin = createClient(url, roleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let keys = await admin.rpc("hub_push_worker_keys", { p_secret: secret });
  if (keys.error) return new Response(null, { status: 503 });
  if (!keys.data?.length) return new Response(null, { status: 401 });
  if (!keys.data[0].public_key) {
    const fresh = webPush.generateVAPIDKeys();
    keys = await admin.rpc("hub_push_worker_keys", {
      p_secret: secret, p_public: fresh.publicKey, p_private: fresh.privateKey,
    });
  }
  if (keys.error || !keys.data?.[0]?.private_key) return new Response(null, { status: 503 });
  const active = { subject: "https://2type-hub.vercel.app", publicKey: keys.data[0].public_key, privateKey: keys.data[0].private_key };
  const deliveries = await admin.rpc("hub_push_take");
  if (deliveries.error) return new Response(null, { status: 503 });

  const outcomes = await Promise.all((deliveries.data ?? []).map(async (job: {
    delivery_id: string; endpoint: string; p256dh: string; auth_key: string; notice_kind: string;
  }) => {
    let result = "failed";
    if (allowedEndpoint(job.endpoint)) {
      try {
        await webPush.sendNotification({ endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth_key } },
          JSON.stringify({ body: messages[job.notice_kind] ?? "Você tem um novo aviso no Hub." }),
          { vapidDetails: active, TTL: 3600, timeout: 10000 });
        result = "sent";
      } catch (error) {
        const code = (error as { statusCode?: number }).statusCode;
        result = code === 404 || code === 410 ? "expired" : !code || code === 429 || code >= 500 ? "retry" : "failed";
      }
    }
    const completed = await admin.rpc("hub_push_finish", { p_id: job.delivery_id, p_result: result });
    return !completed.error;
  }));
  return Response.json({ processed: outcomes.filter(Boolean).length }, { status: outcomes.includes(false) ? 503 : 200 });
});

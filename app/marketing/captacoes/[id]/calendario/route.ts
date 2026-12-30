import { captureCalendar, captureSelect, type Capture } from "../../../../../lib/hub/captures";
import { requireHubMembership } from "../../../../../lib/hub/membership";
import { isTaskId } from "../../../../../lib/hub/tasks";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { supabase, membership }] = await Promise.all([params, requireHubMembership()]);
  if (!isTaskId(id)) return new Response(null, { status: 404 });
  const { data: capture, error } = await supabase.from("hub_captures").select(captureSelect)
    .eq("organization_id", membership.organization_id).eq("task_id", id).maybeSingle()
    .overrideTypes<Capture, { merge: false }>();
  if (error) return new Response(null, { status: 503 });
  if (!capture || capture.task.state === "canceled") return new Response(null, { status: 404 });
  return new Response(captureCalendar(capture, new URL(`/marketing/captacoes/${id}`, request.url).href), { headers: {
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": "attachment; filename=2type-captacao.ics",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}

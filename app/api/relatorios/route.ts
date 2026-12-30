import { requireHubMembership } from "../../../lib/hub/membership";
import { onTimeRate, reportWeek, type ReportCounts, type WeeklyReport } from "../../../lib/hub/reports";

function cell(value: string | number | null | undefined) {
  const raw = String(value ?? "");
  const safe = /^[\s\u0000]*[=+\-@]/u.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function reportRow(kind: string, label: string, sector: string, counts: ReportCounts) {
  const rate = onTimeRate(counts);
  return [kind, label, sector, counts.planned, counts.started, counts.completed, counts.onTime,
    counts.lateCompleted, rate === null ? "" : `${rate}%`, counts.canceled, counts.publications,
    counts.completedTotal, counts.open, counts.inProgress, counts.overdue, counts.peopleWorking];
}

export async function GET(request: Request) {
  const { supabase, membership } = await requireHubMembership();
  const params = new URL(request.url).searchParams;
  const week = reportWeek(params.get("semana") ?? undefined);
  const { data, error } = await supabase.rpc("hub_weekly_report", { p_org: membership.organization_id, p_week: week.start });
  if (error || !data) return Response.json({ error: "Não foi possível exportar o relatório." }, { status: 503 });
  const report = data as WeeklyReport;
  const requested = params.get("visao");
  const rows = [
    ["Grupo", "Nome", "Setor", "Com prazo na semana", "Iniciadas", "Concluídas", "No prazo",
      "Concluídas com atraso", "% no prazo", "Canceladas", "Publicações registradas",
      "Total concluído", "Em aberto agora", "Em andamento agora", "Atrasadas agora", "Pessoas em andamento agora"],
  ] as (string | number)[][];
  const sectorId = params.get("setor");
  const sector = sectorId ? report.ownSectors.find(({ id }) => id === sectorId) : report.ownSectors[0];
  if (requested === "setor" && sector) {
    rows.push(reportRow("Setor", sector.name, sector.name, sector.counts));
  } else if (requested === "empresa" && membership.role === "owner" && report.company) {
    rows.push(reportRow("Empresa", "2Type", "", report.company));
    for (const person of report.people ?? []) rows.push(reportRow("Integrante", person.name, person.department ?? "Sem setor", person.counts));
    for (const sector of report.departments ?? []) rows.push(reportRow("Setor", sector.name, sector.name, sector.counts));
  } else {
    rows.push(reportRow("Pessoal", membership.display_name, report.ownSectors.map(({ name }) => name).join(", "), report.personal));
  }
  const csv = "\ufeff" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
  return new Response(csv, { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="2type-relatorio-${week.start}.csv"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}

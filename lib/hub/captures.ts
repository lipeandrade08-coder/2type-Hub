import type { DirectoryMember } from "./reports";

export const captureSelect = "task_id,client_id,starts_at,ends_at,location,meeting_url,version,client:hub_marketing_clients!inner(id,name),task:hub_tasks!inner(id,title,brief,state,assignee_id,work_department_id,version)";

export type Capture = {
  task_id: string; client_id: string; starts_at: string; ends_at: string;
  location: string; meeting_url: string | null; version: number;
  client: { id: string; name: string };
  task: { id: string; title: string; brief: string; state: string; assignee_id: string; work_department_id: string | null; version: number };
};

export type CaptureAssignee = Pick<DirectoryMember, "user_id" | "display_name" | "sectors">;

const stamp = (date: string) => new Date(date).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const icalText = (value: string) => value.replaceAll("\\", "\\\\").replace(/\r\n|\n|\r/g, "\\n")
  .replaceAll(",", "\\,").replaceAll(";", "\\;").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "");

function foldLine(value: string) {
  const encoder = new TextEncoder();
  let count = 0;
  let line = "";
  for (const character of value) {
    const bytes = encoder.encode(character).length;
    if (count + bytes > 75) {
      line += "\r\n ";
      count = 1;
    }
    line += character;
    count += bytes;
  }
  return line;
}

export function captureCalendar(capture: Capture, detailUrl: string) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//2Type//Hub//PT-BR", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", `UID:${capture.task_id}@2type-hub`, `SEQUENCE:${capture.version}`, `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(capture.starts_at)}`, `DTEND:${stamp(capture.ends_at)}`,
    `SUMMARY:${icalText(`${capture.task.title} · ${capture.client.name}`)}`,
    `LOCATION:${icalText(capture.location)}`, `DESCRIPTION:${icalText(`Detalhes no 2Type Hub: ${detailUrl}`)}`,
    `URL:${detailUrl}`, "END:VEVENT", "END:VCALENDAR", "",
  ].map(foldLine).join("\r\n");
}

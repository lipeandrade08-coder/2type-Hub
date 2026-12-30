import { toTaskDateInput } from "./tasks";

export type ReportCounts = {
  planned: number; started: number; completed: number; onTime: number; lateCompleted: number;
  canceled: number; publications: number; completedTotal: number; open: number; inProgress: number;
  overdue: number; peopleWorking: number;
};
export type PersonReport = {
  id: string; name: string; role: "owner" | "collaborator"; active: boolean;
  department: string | null; counts: ReportCounts;
};
export type DepartmentReport = { id: string | null; name: string; people: number; counts: ReportCounts };
export type WeeklyReport = {
  personal: ReportCounts;
  ownSectors: { id: string; name: string; counts: ReportCounts }[];
  company?: ReportCounts;
  team?: { active: number; collaborators: number; owners: number; inactive: number };
  people?: PersonReport[];
  departments?: DepartmentReport[];
};

const dayMillis = 86_400_000;
const rangeLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" });
const asDate = (date: Date) => date.toISOString().slice(0, 10);

function monday(date: string) {
  const instant = new Date(date + "T00:00:00Z");
  return new Date(instant.getTime() - ((instant.getUTCDay() + 6) % 7) * dayMillis);
}

export function reportWeek(requested?: string) {
  const local = toTaskDateInput(new Date().toISOString()).slice(0, 10);
  const current = monday(local);
  const date = requested && /^20\d\d-\d{2}-\d{2}$/.test(requested) ? new Date(requested + "T00:00Z") : null;
  const picked = date && Number.isFinite(date.getTime()) && asDate(date) === requested && date <= current ?
    monday(asDate(date)) : current;
  return {
    start: asDate(picked),
    current: asDate(current),
    previous: asDate(new Date(picked.getTime() - 7 * dayMillis)),
    next: asDate(new Date(picked.getTime() + 7 * dayMillis)),
    label: `${rangeLabel.format(picked)} a ${rangeLabel.format(new Date(picked.getTime() + 6 * dayMillis))}`,
  };
}

export function onTimeRate(counts: ReportCounts) {
  return counts.completed ? Math.round(100 * counts.onTime / counts.completed) : null;
}

export type Department = { id: string; name: string; description: string };
export type DirectoryMember = {
  user_id: string; display_name: string; role: string; is_active: boolean;
  sectors: Pick<Department, "id" | "name">[]; avatar: string | null;
};

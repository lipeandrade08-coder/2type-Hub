export type TaskResource = { label: string; url: string };
export const maxTaskResources = 6;

export function taskResourceUrl(value: string) {
  if (value.length > 2048 || /[\s\\]/u.test(value) || !/^https?:\/\//i.test(value)) return null;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && !parsed.username && !parsed.password ?
      parsed.href : null;
  } catch {
    return null;
  }
}

type MarketingDetails = { publish_at: string; format: string; client: { name: string } | null };

type CaptureDetails = { starts_at: string; ends_at: string; location: string; meeting_url: string | null; client: { name: string } | null };

export type TaskCardDetails = {
  id: string; title: string; brief: string; due_at: string; started_at: string | null;
  state: "open" | "done" | "canceled";
  resource_links: TaskResource[];
  sector: { name: string } | null;
  marketing: MarketingDetails[] | MarketingDetails | null;
  capture: CaptureDetails[] | CaptureDetails | null;
};

export const taskCardSelect =
  "id,title,brief,due_at,started_at,state,resource_links,sector:hub_departments!hub_tasks_work_department_fkey(name),marketing:hub_marketing_posts(publish_at,format,client:hub_marketing_clients(name)),capture:hub_captures(starts_at,ends_at,location,meeting_url,client:hub_marketing_clients(name))";

export const phaseLabels = {
  production: "Produção", changes: "Ajustes", review: "Revisão",
  approved: "Publicação", published: "Publicado",
} as const;

export type Phase = keyof typeof phaseLabels;
export type ReviewFlow = {
  phase: Phase; round: number; reviewer_id: string; reviewer_name: string; publisher_id: string; publisher_name: string;
  review_due_at: string; publication_url: string | null;
  versions: { round: number; drive_url: string; submitted_at: string; reviewed_at: string | null;
    review_decision: "approve" | "request_changes" | null; note: string | null }[];
};
export type WorkItem = {
  id: string; title: string; version: number; phase: Phase; due_at: string; started_at: string | null; blocked_reason: string | null; tracked: boolean;
};
export type TodayOverview = {
  day: string; total: number; items: WorkItem[];
  captures: { task_id: string; title: string; starts_at: string; ends_at: string; location: string; client: string }[];
};
export type ManagementOverview = {
  stats: { reviewed: number; changes: number; reviewMinutes: number | null };
  risks: (Pick<WorkItem, "id" | "title" | "phase" | "due_at" | "blocked_reason"> & {
      person: string; active: boolean; publish_at: string | null; submitted_at: string | null;
    })[];
  load: { name: string; due_this_week: number; overdue: number; pending: number }[];
};

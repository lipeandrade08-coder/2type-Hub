import { redirect } from "next/navigation";
import type { TaskResource } from "./task-card";
import { requireHubMembership } from "./membership";

export function isTaskId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

export async function requireHubOwner() {
  const session = await requireHubMembership();
  if (session.membership.role !== "owner") redirect("/dashboard");
  return session;
}

export type Assignee = { user_id: string; display_name: string; role: string };
export type TaskFields = { title: string; brief: string; assignee: string; due: string; sector: string; links: TaskResource[] };

const saoPaulo = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function toTaskDateInput(value: string) {
  const parts = Object.fromEntries(saoPaulo.formatToParts(new Date(value)).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

const saoPauloOffset = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Sao_Paulo", timeZoneName: "longOffset",
});

export function parseTaskDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const clock = new Date(value + "Z");
  if (!Number.isFinite(clock.getTime())) return null;
  const offset = saoPauloOffset.formatToParts(clock).find((part) => part.type === "timeZoneName")?.value;
  if (!offset) return null;
  const timestamp = new Date(value + (offset === "GMT" ? "Z" : offset.replace("GMT", "")));
  if (!Number.isFinite(timestamp.getTime()) || toTaskDateInput(timestamp.toISOString()) !== value) return null;
  return timestamp.toISOString();
}

export const taskDate = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});

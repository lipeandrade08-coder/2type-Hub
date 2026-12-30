import { parseTaskDate, toTaskDateInput } from "./tasks";

function monthBoundary(month: string) {
  return parseTaskDate(`${month}-01T00:00`) ?? parseTaskDate(`${month}-01T01:00`) ?? `${month}-01T00:00:00Z`;
}

function monthPoint(year: number, index: number) {
  const date = new Date(Date.UTC(year, index, 1));
  return date.toISOString().slice(0, 7);
}

export function marketingMonth(value?: string) {
  const current = toTaskDateInput(new Date().toISOString()).slice(0, 7);
  const selected = value && /^(?:19\d\d|20\d\d|2100)-(?:0[1-9]|1[0-2])$/.test(value) ? value : current;
  const [year, month] = selected.split("-").map(Number);
  const previous = monthPoint(year, month - 2);
  const next = monthPoint(year, month);
  return {
    selected, previous, next, current,
    start: monthBoundary(selected),
    end: monthBoundary(next),
    label: new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(`${selected}-01T00:00Z`)),
  };
}

export function marketingDay(value: string) {
  return toTaskDateInput(value).slice(0, 10);
}

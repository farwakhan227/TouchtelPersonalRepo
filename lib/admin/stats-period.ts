import { torontoCalendarBounds, torontoDateOf } from "@/lib/admin/calendar-date";

export type StatsParams = { period?: string; from?: string; to?: string };
export type StatsPeriod = ReturnType<typeof resolveStatsPeriod>;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function dateOnly(value: string | undefined) {
  if (!value || !DATE_PATTERN.test(value)) return null;
  const parsed = new Date(`${value}T12:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
}

function addCalendarDays(dateOnlyValue: string, days: number) {
  const noon = new Date(`${dateOnlyValue}T12:00:00.000Z`);
  noon.setUTCDate(noon.getUTCDate() + days);
  return noon.toISOString().slice(0, 10);
}

function torontoWeekday(now: Date) {
  const label = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", weekday: "short" }).format(now);
  return WEEKDAY_INDEX[label] ?? 1;
}

/** Trend grouping follows the selected period (custom ranges stay daily). */
function trendGroupForPeriod(period: string): "daily" | "weekly" | "monthly" {
  if (period === "weekly") return "weekly";
  if (period === "monthly") return "monthly";
  return "daily";
}

function presetRange(period: string, today: string, now: Date) {
  let from = today;
  const to = today;
  if (period === "weekly") from = addCalendarDays(today, -((torontoWeekday(now) + 6) % 7));
  if (period === "monthly") from = `${today.slice(0, 8)}01`;
  return { from, to };
}

/** Inclusive Toronto calendar dates, exclusive SQL upper bound; weeks start Monday in Toronto. */
export function resolveStatsPeriod(params: StatsParams, now = new Date()) {
  const today = torontoDateOf(now.toISOString());
  let period = ["daily", "weekly", "monthly", "custom"].includes(params.period ?? "") ? params.period! : "monthly";
  let from = today;
  let to = today;
  let error: string | null = null;

  if (period !== "custom") {
    const preset = presetRange(period, today, now);
    from = preset.from;
    to = preset.to;
    const customFrom = dateOnly(params.from);
    const customTo = dateOnly(params.to);
    // Manual From/To that differ from the preset are treated as a custom range.
    if (customFrom && customTo && (customFrom !== preset.from || customTo !== preset.to)) {
      period = "custom";
      from = customFrom;
      to = customTo;
      if (customFrom > customTo) error = "Choose valid From and To dates, with From on or before To.";
    }
  } else {
    const customFrom = dateOnly(params.from);
    const customTo = dateOnly(params.to);
    if (!customFrom || !customTo || customFrom > customTo) error = "Choose valid From and To dates, with From on or before To.";
    else {
      from = customFrom;
      to = customTo;
    }
  }

  const group = trendGroupForPeriod(period);
  const startBound = torontoCalendarBounds(from);
  const endBound = torontoCalendarBounds(to);
  return {
    period,
    group,
    from,
    to,
    start: startBound?.start ?? `${from}T05:00:00.000Z`,
    end: endBound?.end ?? `${addCalendarDays(to, 1)}T05:00:00.000Z`,
    error,
  };
}

export function statsInteger(value: unknown) {
  const number = Number(value ?? 0);
  if (!Number.isSafeInteger(number)) throw new Error("Statistics exceed safe integer precision");
  return number;
}

/**
 * Group a stored UTC ISO timestamp into a Toronto calendar interval label.
 * Daily → YYYY-MM-DD; weekly → Monday of that Toronto week; monthly → YYYY-MM-01.
 */
export function statsTrendBucket(iso: string, group: StatsPeriod["group"]) {
  const day = torontoDateOf(iso);
  if (!DATE_PATTERN.test(day)) return "";
  if (group === "monthly") return `${day.slice(0, 8)}01`;
  if (group === "weekly") {
    const weekday = torontoWeekday(new Date(`${day}T12:00:00.000Z`));
    return addCalendarDays(day, -((weekday + 6) % 7));
  }
  return day;
}

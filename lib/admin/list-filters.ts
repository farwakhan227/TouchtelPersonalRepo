import { torontoCalendarBounds, torontoToday } from "@/lib/admin/calendar-date";

const SKIP_TODAY_PARAMS = new Set(["from", "to", "page", "error", "saved", "edit", "period", "preview", "section", "verified", "print"]);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Inclusive store-local (America/Toronto) calendar-day range for admin list filters.
 * Bounds are exclusive-end UTC timestamps so evening sales do not spill into the next UTC day.
 */
export function readDateRange(from?: string, to?: string) {
  const fromDay = dateOnly(from);
  const toDay = dateOnly(to);
  if (fromDay && toDay && fromDay > toDay) {
    return { from: "", to: "", startIso: null as string | null, endIso: null as string | null, error: "From date must be on or before To date." };
  }
  const startIso = fromDay ? torontoCalendarBounds(fromDay)?.start ?? null : null;
  const endIso = toDay ? torontoCalendarBounds(toDay)?.end ?? null : null;
  return {
    from: fromDay ?? "",
    to: toDay ?? "",
    startIso,
    endIso,
    error: null as string | null,
  };
}

function dateOnly(value: string | undefined) {
  if (!value || !DATE_PATTERN.test(value)) return null;
  const parsed = new Date(`${value}T12:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
}

/** Store-local calendar day (America/Toronto) for admin “Today” filters. */
export function todayDateString(now = new Date()) {
  return torontoToday(now);
}

export function isTodayFilter(from?: string, to?: string) {
  const today = todayDateString();
  return Boolean(from && to && from === today && to === today);
}

/** Preserve other list filters while forcing From/To to today. */
export function todayFilterHref(pathname: string, current?: Record<string, string | undefined>) {
  const today = todayDateString();
  const query = new URLSearchParams();
  if (current) {
    for (const [key, value] of Object.entries(current)) {
      if (SKIP_TODAY_PARAMS.has(key) || !value?.trim()) continue;
      query.set(key, value.trim());
    }
  }
  query.set("from", today);
  query.set("to", today);
  return `${pathname}?${query.toString()}`;
}

export function hasActiveFilters(params: Record<string, string | undefined>) {
  return Object.values(params).some((value) => Boolean(value?.trim()));
}

const STORE_TIME_ZONE = "America/Toronto";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Calendar date in the store time zone for a stored ISO timestamp. */
export function torontoDateOf(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: STORE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Current store-local calendar day (America/Toronto). */
export function torontoToday(now = new Date()) {
  return torontoDateOf(now.toISOString());
}

/** Date + time in the store time zone for admin list/detail displays. */
export function formatTorontoDateTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-CA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: STORE_TIME_ZONE,
  }).format(date);
}

/** Date only (medium) in America/Toronto for a stored UTC ISO timestamp. */
export function formatTorontoDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-CA", {
    dateStyle: "medium",
    timeZone: STORE_TIME_ZONE,
  }).format(date);
}

/**
 * Format a store calendar day (`YYYY-MM-DD`) for display without shifting the day.
 * Use for expense / preferred-date fields that are already Toronto calendar dates.
 */
export function formatTorontoCalendarDay(dateOnly: string) {
  if (!DATE_PATTERN.test(dateOnly)) return dateOnly;
  const [year, month, day] = dateOnly.split("-").map(Number);
  return new Intl.DateTimeFormat("en-CA", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** `datetime-local` value (`YYYY-MM-DDTHH:mm`) in America/Toronto for a stored UTC ISO timestamp. */
export function formatTorontoDateTimeLocal(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: STORE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${value("year")}-${value("month")}-${value("day")}T${value("hour")}:${value("minute")}`;
}

/**
 * Parse a Toronto `datetime-local` value (`YYYY-MM-DDTHH:mm` or with seconds) to UTC ISO.
 * Returns null for invalid or non-round-trippable local times.
 */
export function parseTorontoDateTimeLocal(value: string) {
  const trimmed = value.trim();
  const withSeconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed}:00`
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)
      ? trimmed
      : null;
  if (!withSeconds) return null;
  const instant = zonedLocalToUtc(withSeconds);
  if (!instant || Number.isNaN(instant.getTime())) return null;
  if (formatTorontoDateTimeLocal(instant.toISOString()) !== withSeconds.slice(0, 16)) return null;
  return instant.toISOString();
}

function torontoClockOf(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "12:00:00";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: STORE_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${value("hour")}:${value("minute")}:${value("second")}`;
}

function timeZoneOffsetMs(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(value("year"), value("month") - 1, value("day"), value("hour"), value("minute"), value("second"));
  return asUtc - date.getTime();
}

function zonedLocalToUtc(localValue: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(localValue);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const guessedOffset = timeZoneOffsetMs(new Date(utcGuess), STORE_TIME_ZONE);
  let utc = utcGuess - guessedOffset;
  const correctedOffset = timeZoneOffsetMs(new Date(utc), STORE_TIME_ZONE);
  if (correctedOffset !== guessedOffset) utc = utcGuess - correctedOffset;
  return new Date(utc);
}

function nextCalendarDay(dateOnly: string) {
  const noon = new Date(`${dateOnly}T12:00:00Z`);
  noon.setUTCDate(noon.getUTCDate() + 1);
  return noon.toISOString().slice(0, 10);
}

function isValidDateOnly(value: string) {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * One store-local calendar day as exclusive UTC ISO bounds `[start, end)`.
 * Example: 2026-12-05 in America/Toronto → [2026-12-05T05:00:00.000Z, 2026-12-06T05:00:00.000Z) in EST.
 */
export function torontoCalendarBounds(dateOnly: string) {
  if (!isValidDateOnly(dateOnly)) return null;
  const start = zonedLocalToUtc(`${dateOnly}T00:00:00`);
  const end = zonedLocalToUtc(`${nextCalendarDay(dateOnly)}T00:00:00`);
  if (!start || !end) {
    const fallbackStart = `${dateOnly}T05:00:00.000Z`;
    return { start: fallbackStart, end: new Date(new Date(fallbackStart).getTime() + 86400000).toISOString() };
  }
  return { start: start.toISOString(), end: end.toISOString() };
}

/** Inclusive Toronto calendar day as exclusive UTC ISO bounds `[start, end)`. */
export function torontoDayRange(now = new Date()) {
  const day = torontoDateOf(now.toISOString());
  const bounds = torontoCalendarBounds(day);
  if (!bounds) {
    const fallbackStart = `${day}T05:00:00.000Z`;
    return { day, start: fallbackStart, end: new Date(new Date(fallbackStart).getTime() + 86400000).toISOString() };
  }
  return { day, start: bounds.start, end: bounds.end };
}

/**
 * Replace the store-calendar date of an existing timestamp while keeping its
 * Toronto clock time. Returns ISO UTC.
 */
export function replaceTorontoDate(previousIso: string, dateOnly: string) {
  if (!DATE_PATTERN.test(dateOnly)) return null;
  const parsed = new Date(`${dateOnly}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateOnly) return null;
  if (Number(dateOnly.slice(0, 4)) < 2020) return null;
  const instant = zonedLocalToUtc(`${dateOnly}T${torontoClockOf(previousIso)}`);
  if (!instant || Number.isNaN(instant.getTime())) return null;
  return instant.toISOString();
}

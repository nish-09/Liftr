/**
 * Local timezone-safe date utilities for daily nutrition, hydration, steps, and activity tracking.
 * Prevents UTC midnight rollover bugs (e.g. IST +05:30 logging late night or early morning).
 */

export function getEffectiveTimeZone(preferredTimeZone?: string | null): string {
  if (preferredTimeZone && preferredTimeZone !== "UTC") {
    return preferredTimeZone;
  }
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved) return resolved;
  } catch {
    // Fallback to UTC in restricted environments
  }
  return "UTC";
}

/**
 * Formats a Date into `YYYY-MM-DD` in the user's effective local timezone.
 */
export function getLocalDateString(
  date: Date = new Date(),
  preferredTimeZone?: string | null
): string {
  const tz = getEffectiveTimeZone(preferredTimeZone);
  try {
    // en-CA produces ISO-style YYYY-MM-DD
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);

    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Invalid timezone string -> fall back to local calendar getters
  }

  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Shifts a `YYYY-MM-DD` calendar date string by `deltaDays` without timezone drift.
 */
export function shiftLocalDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Generates an ascending array of `daysCount` YYYY-MM-DD strings ending on `endDateStr`.
 */
export function getDateRangeDays(endDateStr: string, daysCount: number): string[] {
  const safeCount = Math.max(1, Math.min(366, Math.floor(daysCount)));
  const dates: string[] = [];
  for (let i = safeCount - 1; i >= 0; i--) {
    dates.push(shiftLocalDate(endDateStr, -i));
  }
  return dates;
}

/**
 * Generates ascending YYYY-MM-DD strings inclusively between `startDate` and `endDate`.
 */
export function getInclusiveDateRange(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const dates: string[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 366) {
    dates.push(cursor);
    cursor = shiftLocalDate(cursor, 1);
    guard++;
  }
  return dates;
}

export function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

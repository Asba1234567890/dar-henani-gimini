export const PROPERTY_TIMEZONE = "Africa/Tunis";

const TUNIS_DATE_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: PROPERTY_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const TUNIS_PARTS_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: PROPERTY_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Returns the UTC offset (in ms) of Africa/Tunis at the given instant. */
function getTunisOffsetMs(instant: Date): number {
  const parts = TUNIS_PARTS_FMT.formatToParts(instant);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour),
    Number(map.minute),
    Number(map.second),
    0
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Converts a wall-clock Africa/Tunis date (Y, M 1..12, D, h, m, s, ms) into a real UTC Date instant. */
export function tunisWallTimeToDate(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0
): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms));
  const offset = getTunisOffsetMs(guess);
  return new Date(guess.getTime() - offset);
}

/** Returns "YYYY-MM-DD" for a Date in Africa/Tunis timezone. */
export function formatTunisDateKey(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return TUNIS_DATE_FMT.format(d);
}

/** Returns "YYYY-MM" for a Date in Africa/Tunis timezone. */
export function formatTunisMonthKey(date: Date | string): string {
  return formatTunisDateKey(date).slice(0, 7);
}

/** Today's calendar date in Africa/Tunis as "YYYY-MM-DD". */
export function tunisTodayISO(now = new Date()): string {
  return formatTunisDateKey(now);
}

/** Adds `deltaDays` to a "YYYY-MM-DD" calendar key safely without DST/timezone drift. */
export function addDaysToKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/** Parses a YYYY-MM-DD key into [year, month(1..12), day]. Returns null if invalid. */
export function parseDateKey(key: string): [number, number, number] | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const [y, m, d] = key.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return [y, m, d];
}

/** Returns [start, end] instants covering the full Africa/Tunis calendar day (00:00:00.000 to 23:59:59.999). */
export function tunisDayRange(dateOrKey: Date | string = new Date()): {
  start: Date;
  end: Date;
  nextDayStart: Date;
  dateKey: string;
} {
  const key =
    typeof dateOrKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateOrKey)
      ? dateOrKey
      : formatTunisDateKey(dateOrKey);
  const [y, m, d] = key.split("-").map(Number);
  const start = tunisWallTimeToDate(y, m, d, 0, 0, 0, 0);
  const nextKey = addDaysToKey(key, 1);
  const [ny, nm, nd] = nextKey.split("-").map(Number);
  const nextDayStart = tunisWallTimeToDate(ny, nm, nd, 0, 0, 0, 0);
  const end = new Date(nextDayStart.getTime() - 1);
  return { start, end, nextDayStart, dateKey: key };
}

/** Returns [start, end] for the current ISO week (Monday 00:00 → Sunday 23:59:59.999) in Africa/Tunis. */
export function tunisWeekRange(now = new Date()): { start: Date; end: Date; startKey: string; endKey: string } {
  const todayKey = tunisTodayISO(now);
  const [y, m, d] = todayKey.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
  const daysFromMonday = (dow + 6) % 7;
  const startKey = addDaysToKey(todayKey, -daysFromMonday);
  const endKey = addDaysToKey(startKey, 6);
  return {
    start: tunisDayRange(startKey).start,
    end: tunisDayRange(endKey).end,
    startKey,
    endKey,
  };
}

/** Returns [start, end] for the current month in Africa/Tunis. */
export function tunisMonthRange(now = new Date()): { start: Date; end: Date; startKey: string; endKey: string } {
  const todayKey = tunisTodayISO(now);
  const [y, m] = todayKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const startKey = `${y}-${String(m).padStart(2, "0")}-01`;
  const endKey = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return {
    start: tunisDayRange(startKey).start,
    end: tunisDayRange(endKey).end,
    startKey,
    endKey,
  };
}

/** Returns [start, end] for the current year in Africa/Tunis. */
export function tunisYearRange(now = new Date()): { start: Date; end: Date; startKey: string; endKey: string } {
  const y = Number(tunisTodayISO(now).slice(0, 4));
  const startKey = `${y}-01-01`;
  const endKey = `${y}-12-31`;
  return {
    start: tunisDayRange(startKey).start,
    end: tunisDayRange(endKey).end,
    startKey,
    endKey,
  };
}

/** Returns validated [start, end] for custom YYYY-MM-DD inputs; swaps inverted bounds, falls back to current month if invalid. */
export function tunisCustomRange(
  from?: string,
  to?: string,
  now = new Date()
): { start: Date; end: Date; startKey: string; endKey: string } {
  const pFrom = from ? parseDateKey(from) : null;
  const pTo = to ? parseDateKey(to) : null;
  if (!pFrom || !pTo) return tunisMonthRange(now);
  const [startKey, endKey] = from! <= to! ? [from!, to!] : [to!, from!];
  return {
    start: tunisDayRange(startKey).start,
    end: tunisDayRange(endKey).end,
    startKey,
    endKey,
  };
}

/** Returns every YYYY-MM-DD key inclusive between startKey and endKey. */
export function eachDateKeyBetween(startKey: string, endKey: string): string[] {
  const result: string[] = [];
  if (startKey > endKey) return result;
  let cur = startKey;
  while (cur <= endKey) {
    result.push(cur);
    cur = addDaysToKey(cur, 1);
  }
  return result;
}

/** Returns every YYYY-MM key inclusive between startKey and endKey. */
export function eachMonthKeyBetween(startKey: string, endKey: string): string[] {
  const result: string[] = [];
  if (startKey > endKey) return result;
  let [y, m] = startKey.split("-").map(Number);
  const [ey, em] = endKey.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    result.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return result;
}

/** Number of calendar days between two YYYY-MM-DD keys (end - start). */
export function diffCalendarDays(startKey: string, endKey: string): number {
  const [sy, sm, sd] = startKey.split("-").map(Number);
  const [ey, em, ed] = endKey.split("-").map(Number);
  const s = Date.UTC(sy, sm - 1, sd);
  const e = Date.UTC(ey, em - 1, ed);
  return Math.round((e - s) / 86400000);
}

/** True if an eventDate's calendar day in Africa/Tunis is strictly before today. */
export function isEventInPast(eventDate: Date | string | null | undefined, now = new Date()): boolean {
  if (!eventDate) return false;
  return formatTunisDateKey(eventDate) < tunisTodayISO(now);
}

/** Formats a YYYY-MM-DD key as a readable label without timezone shift. */
export function formatDateKeyLabel(
  dateKey: string,
  locale: string,
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }
): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  const [y, m, d] = parsed;
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(noonUtc);
}

/** Formats a YYYY-MM key as a readable month label without timezone shift. */
export function formatMonthKeyLabel(monthKey: string, locale: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  const noonUtc = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0));
  return new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" }).format(noonUtc);
}

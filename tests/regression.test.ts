import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  PROPERTY_TIMEZONE,
  addDaysToKey,
  diffCalendarDays,
  eachDateKeyBetween,
  eachMonthKeyBetween,
  formatTunisDateKey,
  formatTunisMonthKey,
  isEventInPast,
  parseDateKey,
  tunisCustomRange,
  tunisDayRange,
  tunisMonthRange,
  tunisWallTimeToDate,
  tunisWeekRange,
  tunisYearRange,
} from "../src/lib/dates";
import {
  generateSecureTempPassword,
  timingSafeSecretEqual,
} from "../src/lib/auth/crypto";
import {
  SESSION_MAX_AGE_SECONDS,
  sanitizeNextPath,
  signSession,
  verifySession,
} from "../src/lib/auth/session";
import {
  MONEY_EPSILON,
  computePaymentStatus,
  roundMoney,
} from "../src/lib/status";
import {
  EVENT_BLOCKING_STATUSES,
  STAY_BLOCKING_STATUSES,
  deriveReservation,
  doTimeRangesOverlap,
} from "../src/lib/reservation-rules";
import { formatCurrency, formatDate } from "../src/lib/utils";
import { formatReservationNotificationBody } from "../src/lib/notification-format";
import en from "../src/lib/i18n/dictionaries/en";
import fr from "../src/lib/i18n/dictionaries/fr";

// Set deterministic test secret for session signing tests
process.env.AUTH_SECRET = "dar-henani-regression-test-secret-32-chars-min";

// ---------------------------------------------------------------------------
// C2: Paid future events remain blocking and are NOT treated as past
// ---------------------------------------------------------------------------
test("C2: EVENT_BLOCKING_STATUSES includes COMPLETED and excludes CANCELLED/NO_SHOW", () => {
  assert.ok(EVENT_BLOCKING_STATUSES.includes("COMPLETED"));
  assert.ok(EVENT_BLOCKING_STATUSES.includes("CONFIRMED"));
  assert.ok(EVENT_BLOCKING_STATUSES.includes("PENDING"));
  assert.ok(EVENT_BLOCKING_STATUSES.includes("CHECKED_IN"));
  assert.ok(!EVENT_BLOCKING_STATUSES.includes("CANCELLED" as never));
  assert.ok(!EVENT_BLOCKING_STATUSES.includes("NO_SHOW" as never));

  assert.ok(STAY_BLOCKING_STATUSES.includes("CONFIRMED"));
  assert.ok(STAY_BLOCKING_STATUSES.includes("PENDING"));
  assert.ok(STAY_BLOCKING_STATUSES.includes("CHECKED_IN"));
  assert.ok(!STAY_BLOCKING_STATUSES.includes("CHECKED_OUT" as never));
  assert.ok(!STAY_BLOCKING_STATUSES.includes("CANCELLED" as never));
});

test("C2: isEventInPast compares strictly by Africa/Tunis calendar day", () => {
  // 2026-06-15 23:30 UTC is already 2026-06-16 00:30 in Africa/Tunis (UTC+1)
  const lateUtcNow = new Date("2026-06-15T23:30:00.000Z");
  assert.equal(formatTunisDateKey(lateUtcNow), "2026-06-16");

  const june15Event = tunisWallTimeToDate(2026, 6, 15, 12, 0, 0);
  const june16Event = tunisWallTimeToDate(2026, 6, 16, 12, 0, 0);
  const june17Event = tunisWallTimeToDate(2026, 6, 17, 12, 0, 0);

  assert.equal(isEventInPast(june15Event, lateUtcNow), true);
  assert.equal(isEventInPast(june16Event, lateUtcNow), false);
  assert.equal(isEventInPast(june17Event, lateUtcNow), false);
  assert.equal(isEventInPast(null, lateUtcNow), false);
  assert.equal(isEventInPast(undefined, lateUtcNow), false);
});

// ---------------------------------------------------------------------------
// C3 & H2: Half-open event time-range overlap check
// ---------------------------------------------------------------------------
test("C3/H2: doTimeRangesOverlap handles back-to-back, partial, exact, and missing ranges", () => {
  // Back-to-back events should NOT overlap
  assert.equal(doTimeRangesOverlap("10:00", "14:00", "14:00", "18:00"), false);
  assert.equal(doTimeRangesOverlap("14:00", "18:00", "10:00", "14:00"), false);

  // Overlapping ranges
  assert.equal(doTimeRangesOverlap("10:00", "14:00", "13:30", "16:00"), true);
  assert.equal(doTimeRangesOverlap("10:00", "18:00", "12:00", "14:00"), true);
  assert.equal(doTimeRangesOverlap("10:00", "14:00", "10:00", "14:00"), true);

  // Disjoint ranges
  assert.equal(doTimeRangesOverlap("09:00", "11:00", "12:00", "15:00"), false);

  // Null / undefined safety
  assert.equal(doTimeRangesOverlap(null, "14:00", "10:00", "12:00"), false);
  assert.equal(doTimeRangesOverlap("10:00", undefined, "10:00", "12:00"), false);
});

// ---------------------------------------------------------------------------
// C4 & C5: Session signing, tokenVersion, absolute max-age, open-redirect guard
// ---------------------------------------------------------------------------
test("C5: signSession and verifySession preserve tokenVersion and enforce absolute 7-day cap", async () => {
  const token = await signSession({
    sub: "user_1",
    username: "admin",
    name: "Admin User",
    role: "ADMIN",
    language: "FR",
    tv: 3,
  });

  const decoded = await verifySession(token);
  assert.ok(decoded);
  assert.equal(decoded.sub, "user_1");
  assert.equal(decoded.username, "admin");
  assert.equal(decoded.role, "ADMIN");
  assert.equal(decoded.language, "FR");
  assert.equal(decoded.tv, 3);
  assert.equal(typeof decoded.authTime, "number");

  // Tampered token must fail
  assert.equal(await verifySession(`${token}x`), null);

  // Session whose authTime exceeds 7-day cap must be rejected
  const staleToken = await signSession({
    sub: "user_1",
    username: "admin",
    name: "Admin User",
    role: "ADMIN",
    language: "EN",
    tv: 3,
    authTime: Math.floor(Date.now() / 1000) - SESSION_MAX_AGE_SECONDS - 60,
  });
  assert.equal(await verifySession(staleToken), null);
});

test("H4: sanitizeNextPath prevents open redirects and preserves safe relative paths", () => {
  assert.equal(sanitizeNextPath("/reservations"), "/reservations");
  assert.equal(sanitizeNextPath("/reservations/res_1?tab=payments"), "/reservations/res_1?tab=payments");
  assert.equal(sanitizeNextPath("  /analytics?range=month  "), "/analytics?range=month");

  // Unsafe inputs fall back to /dashboard
  assert.equal(sanitizeNextPath("//evil.com/phish"), "/dashboard");
  assert.equal(sanitizeNextPath("https://evil.com"), "/dashboard");
  assert.equal(sanitizeNextPath("javascript:alert(1)"), "/dashboard");
  assert.equal(sanitizeNextPath("/login"), "/dashboard");
  assert.equal(sanitizeNextPath("/login?next=/dashboard"), "/dashboard");
  assert.equal(sanitizeNextPath("/api/cron/reminders"), "/dashboard");
  assert.equal(sanitizeNextPath(""), "/dashboard");
  assert.equal(sanitizeNextPath(null), "/dashboard");
});

// ---------------------------------------------------------------------------
// C6 & H6: Constant-time secret comparison & cryptographic temp password
// ---------------------------------------------------------------------------
test("C6: timingSafeSecretEqual compares secrets reliably regardless of length", () => {
  assert.equal(timingSafeSecretEqual("super-secret-token", "super-secret-token"), true);
  assert.equal(timingSafeSecretEqual("super-secret-token", "super-secret-tokeN"), false);
  assert.equal(timingSafeSecretEqual("short", "much-longer-secret"), false);
  assert.equal(timingSafeSecretEqual("", "non-empty"), false);
  assert.equal(timingSafeSecretEqual("", ""), true);
});

test("H6: generateSecureTempPassword creates unique, high-entropy passwords of requested length", () => {
  const pw1 = generateSecureTempPassword();
  const pw2 = generateSecureTempPassword();
  const pw20 = generateSecureTempPassword(20);

  assert.equal(pw1.length, 14);
  assert.equal(pw2.length, 14);
  assert.equal(pw20.length, 20);
  assert.notEqual(pw1, pw2);
  assert.match(pw1, /^[ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#%]+$/);
});

// ---------------------------------------------------------------------------
// H1: Africa/Tunis timezone date ranges & helpers
// ---------------------------------------------------------------------------
test("H1: Africa/Tunis timezone helpers compute accurate day, week, month, year, and custom ranges", () => {
  assert.equal(PROPERTY_TIMEZONE, "Africa/Tunis");

  // 2026-07-15 23:30 UTC is 2026-07-16 00:30 in Africa/Tunis (UTC+1)
  const sampleNow = new Date("2026-07-15T23:30:00.000Z");
  assert.equal(formatTunisDateKey(sampleNow), "2026-07-16");
  assert.equal(formatTunisMonthKey(sampleNow), "2026-07");

  const day = tunisDayRange("2026-07-16");
  assert.equal(day.dateKey, "2026-07-16");
  assert.equal(day.start.toISOString(), "2026-07-15T23:00:00.000Z");
  assert.equal(day.nextDayStart.toISOString(), "2026-07-16T23:00:00.000Z");
  assert.equal(day.end.toISOString(), "2026-07-16T22:59:59.999Z");

  // 2026-07-16 is a Thursday -> ISO week is Mon 2026-07-13 to Sun 2026-07-19
  const week = tunisWeekRange(sampleNow);
  assert.equal(week.startKey, "2026-07-13");
  assert.equal(week.endKey, "2026-07-19");

  const month = tunisMonthRange(sampleNow);
  assert.equal(month.startKey, "2026-07-01");
  assert.equal(month.endKey, "2026-07-31");

  const year = tunisYearRange(sampleNow);
  assert.equal(year.startKey, "2026-01-01");
  assert.equal(year.endKey, "2026-12-31");

  // Custom range swaps inverted bounds and falls back on invalid keys
  const swapped = tunisCustomRange("2026-08-20", "2026-08-05", sampleNow);
  assert.equal(swapped.startKey, "2026-08-05");
  assert.equal(swapped.endKey, "2026-08-20");

  const fallback = tunisCustomRange("2026-02-30", "2026-03-01", sampleNow);
  assert.equal(fallback.startKey, "2026-07-01");
  assert.equal(fallback.endKey, "2026-07-31");

  assert.equal(parseDateKey("2026-02-29"), null); // 2026 is not a leap year
  assert.deepEqual(parseDateKey("2024-02-29"), [2024, 2, 29]);

  assert.equal(addDaysToKey("2026-01-31", 1), "2026-02-01");
  assert.equal(diffCalendarDays("2026-07-10", "2026-07-15"), 5);
  assert.deepEqual(eachDateKeyBetween("2026-07-30", "2026-08-02"), [
    "2026-07-30",
    "2026-07-31",
    "2026-08-01",
    "2026-08-02",
  ]);
  assert.deepEqual(eachMonthKeyBetween("2026-11-01", "2027-02-15"), [
    "2026-11",
    "2026-12",
    "2027-01",
    "2027-02",
  ]);
});

// ---------------------------------------------------------------------------
// M1 & M7: Monetary precision, payment status, currency & date formatting
// ---------------------------------------------------------------------------
test("M1: roundMoney, computePaymentStatus, and deriveReservation avoid IEEE-754 float drift", () => {
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(roundMoney(100.005), 100.01);
  assert.equal(roundMoney(Number.NaN), 0);
  assert.equal(MONEY_EPSILON, 0.005);

  assert.equal(computePaymentStatus(0.3, 0.1 + 0.2), "PAID");
  assert.equal(computePaymentStatus(500, 0), "UNPAID");
  assert.equal(computePaymentStatus(500, 200), "PARTIALLY_PAID");
  assert.equal(computePaymentStatus(500, 500), "PAID");
  assert.equal(computePaymentStatus(500, 499.996), "PAID");
  assert.equal(computePaymentStatus(0, 0), "UNPAID");

  const derived = deriveReservation({
    totalAmount: 1000,
    payments: [{ amount: 333.33 }, { amount: 333.33 }, { amount: 333.34 }],
  });
  assert.equal(derived.amountPaid, 1000);
  assert.equal(derived.remainingAmount, 0);
  assert.equal(derived.paymentStatus, "PAID");
});

test("M4/H1: formatCurrency handles ISO and non-ISO codes; formatDate uses Africa/Tunis", () => {
  const tnd = formatCurrency(1250, "TND", "FR");
  assert.ok(tnd.includes("TND") || tnd.includes("DT"));

  const eur = formatCurrency(250.5, "EUR", "EN");
  assert.ok(eur.includes("250.5"));

  // Non-ISO custom symbol must never throw RangeError
  const custom = formatCurrency(450, "DT", "FR");
  assert.ok(custom.includes("450") && custom.includes("DT"));

  // 2026-06-15 23:30 UTC -> 16 Jun 2026 in Africa/Tunis
  const formatted = formatDate("2026-06-15T23:30:00.000Z", {}, "EN");
  assert.ok(formatted.includes("16"), `Expected day 16 in Africa/Tunis, got: ${formatted}`);
});

test("M3: formatReservationNotificationBody renders localized STAY and EVENT summaries", () => {
  const stayBodyFr = formatReservationNotificationBody(
    {
      code: "DH-2026-0042",
      type: "STAY",
      checkIn: tunisWallTimeToDate(2026, 7, 10, 14, 0),
      checkOut: tunisWallTimeToDate(2026, 7, 12, 11, 0),
      adults: 2,
      children: 1,
      eventDate: null,
      eventStart: null,
      eventEnd: null,
      guestCount: null,
      totalAmount: 650,
      guest: { firstName: "Amine", lastName: "Ben Ali" },
      room: { name: "Suite Jasmin" },
      eventSpace: null,
      createdBy: { name: "Nadia" },
    },
    "FR",
    "TND"
  );
  assert.ok(stayBodyFr.includes("DH-2026-0042"));
  assert.ok(stayBodyFr.includes("Suite Jasmin"));
  assert.ok(stayBodyFr.includes("10/07/2026 → 12/07/2026"));

  const eventBodyEn = formatReservationNotificationBody(
    {
      code: "DH-2026-0043",
      type: "EVENT",
      checkIn: null,
      checkOut: null,
      adults: null,
      children: null,
      eventDate: tunisWallTimeToDate(2026, 8, 20, 12, 0),
      eventStart: "18:00",
      eventEnd: "23:00",
      guestCount: 80,
      totalAmount: 4500,
      guest: { firstName: "Sonia", lastName: "Trabelsi" },
      room: null,
      eventSpace: { name: "Cour Centrale" },
      createdBy: { name: "Nadia" },
    },
    "EN",
    "EUR"
  );
  assert.ok(eventBodyEn.includes("DH-2026-0043"));
  assert.ok(eventBodyEn.includes("Cour Centrale"));
  assert.ok(eventBodyEn.includes("18:00–23:00"));
});

// ---------------------------------------------------------------------------
// H9: EN and FR i18n dictionaries have identical key structure
// ---------------------------------------------------------------------------
function collectKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

test("H9: EN and FR dictionaries have 100% key parity", () => {
  const enKeys = collectKeys(en as unknown as Record<string, unknown>);
  const frKeys = collectKeys(fr as unknown as Record<string, unknown>);
  assert.deepEqual(enKeys, frKeys);
});

// ---------------------------------------------------------------------------
// Production migration safety check
// ---------------------------------------------------------------------------
test("Migrations: new SQL migrations are additive, non-destructive, and Africa/Tunis-aware", () => {
  const root = process.cwd();
  const mig1 = fs.readFileSync(
    path.join(root, "prisma/migrations/20261129000100_guard_future_event_auto_complete/migration.sql"),
    "utf8"
  );
  const mig2 = fs.readFileSync(
    path.join(root, "prisma/migrations/20261129000200_add_user_token_version_and_indexes/migration.sql"),
    "utf8"
  );

  for (const [name, sql] of [
    ["guard_future_event_auto_complete", mig1],
    ["add_user_token_version_and_indexes", mig2],
  ] as const) {
    assert.doesNotMatch(sql, /\bDROP\s+TABLE\b/i, `${name} must not DROP TABLE`);
    assert.doesNotMatch(sql, /\bTRUNCATE\b/i, `${name} must not TRUNCATE`);
    assert.doesNotMatch(sql, /\bDELETE\s+FROM\b/i, `${name} must not DELETE rows`);
  }

  assert.match(mig1, /Africa\/Tunis/, "C2 migration must evaluate event dates in Africa/Tunis");
  assert.match(mig2, /ADD COLUMN IF NOT EXISTS "tokenVersion"/, "C5 migration must be idempotent");
  assert.match(mig2, /CREATE INDEX IF NOT EXISTS/, "M7 index migration must be idempotent");
});

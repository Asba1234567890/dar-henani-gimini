"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CalendarPlus, BedDouble, PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, formatCurrency } from "@/lib/utils";
import {
  addDaysToKey,
  formatDateKeyLabel,
  formatMonthKeyLabel,
  formatTunisDateKey,
  tunisTodayISO,
} from "@/lib/dates";
import {
  paymentStatusLabel,
  paymentStatusVariant,
  reservationStatusLabel,
  reservationStatusVariant,
} from "@/lib/status";
import { useI18n } from "@/lib/i18n/provider";
import { usePropertySettings } from "@/components/providers/session-provider";
import type { ReservationListItem } from "@/components/reservations/reservations-client";

function getMonthDaysGrid(year: number, month: number): { key: string; inMonth: boolean }[] {
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  // ISO Monday-first offset: Mon=0..Sun=6
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7;
  const firstDateKey = `${year}-${String(month).padStart(2, "0")}-01`;
  const gridStart = addDaysToKey(firstDateKey, -startOffset);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;

  const cells: { key: string; inMonth: boolean }[] = [];
  const monthPrefix = `${year}-${String(month).padStart(2, "0")}`;
  for (let i = 0; i < totalCells; i++) {
    const key = addDaysToKey(gridStart, i);
    cells.push({ key, inMonth: key.startsWith(monthPrefix) });
  }
  return cells;
}

export function ReservationsCalendar({
  reservations,
  onCreateForDate,
}: {
  reservations: ReservationListItem[];
  onCreateForDate: (dateKey: string) => void;
}) {
  const { t, dict, language } = useI18n();
  const settings = usePropertySettings();
  const locale = language === "FR" ? "fr-FR" : "en-GB";

  const todayKey = useMemo(() => tunisTodayISO(), []);
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const [y, m] = todayKey.split("-").map(Number);
    return { year: y, month: m };
  });
  const [selectedDay, setSelectedDay] = useState<string>(todayKey);

  const monthKey = `${viewMonth.year}-${String(viewMonth.month).padStart(2, "0")}`;
  const gridCells = useMemo(
    () => getMonthDaysGrid(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month]
  );

  // Localized weekday headers starting on Monday (2024-01-01 is a Monday).
  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2024, 0, 1 + i))));
  }, [locale]);

  // Map each visible YYYY-MM-DD key to the reservations active on that day.
  const reservationsByDay = useMemo(() => {
    const map = new Map<string, ReservationListItem[]>();
    if (gridCells.length === 0) return map;
    const minKey = gridCells[0].key;
    const maxKey = gridCells[gridCells.length - 1].key;

    for (const r of reservations) {
      if (r.type === "STAY") {
        if (!r.checkIn) continue;
        const startKey = formatTunisDateKey(r.checkIn);
        const endKeyExclusive = r.checkOut ? formatTunisDateKey(r.checkOut) : addDaysToKey(startKey, 1);
        const effectiveEnd = endKeyExclusive > startKey ? endKeyExclusive : addDaysToKey(startKey, 1);
        if (effectiveEnd <= minKey || startKey > maxKey) continue;

        let cur = startKey < minKey ? minKey : startKey;
        const stop = effectiveEnd > addDaysToKey(maxKey, 1) ? addDaysToKey(maxKey, 1) : effectiveEnd;
        while (cur < stop) {
          const list = map.get(cur) ?? [];
          list.push(r);
          map.set(cur, list);
          cur = addDaysToKey(cur, 1);
        }
      } else {
        if (!r.eventDate) continue;
        const evKey = formatTunisDateKey(r.eventDate);
        if (evKey < minKey || evKey > maxKey) continue;
        const list = map.get(evKey) ?? [];
        list.push(r);
        map.set(evKey, list);
      }
    }
    return map;
  }, [reservations, gridCells]);

  const monthReservationCount = useMemo(() => {
    const ids = new Set<string>();
    for (const cell of gridCells) {
      if (!cell.inMonth) continue;
      for (const r of reservationsByDay.get(cell.key) ?? []) {
        ids.add(r.id);
      }
    }
    return ids.size;
  }, [gridCells, reservationsByDay]);

  const selectedReservations = reservationsByDay.get(selectedDay) ?? [];

  function shiftMonth(delta: number) {
    setViewMonth((prev) => {
      let m = prev.month + delta;
      let y = prev.year;
      if (m < 1) {
        m = 12;
        y -= 1;
      } else if (m > 12) {
        m = 1;
        y += 1;
      }
      return { year: y, month: m };
    });
  }

  function goToday() {
    const [y, m] = todayKey.split("-").map(Number);
    setViewMonth({ year: y, month: m });
    setSelectedDay(todayKey);
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="capitalize">{formatMonthKeyLabel(monthKey, locale)}</CardTitle>
            <p className="text-xs text-text-secondary">
              {t("reservations.calendarMonthReservations", { count: monthReservationCount })}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => shiftMonth(-1)}
              aria-label={t("reservations.previousMonth")}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={goToday}>
              {t("common.today")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => shiftMonth(1)}
              aria-label={t("reservations.nextMonth")}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="px-3 pb-4 sm:px-5">
          <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {weekdayLabels.map((label) => (
              <div key={label} className="py-1">
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {gridCells.map(({ key, inMonth }) => {
              const items = reservationsByDay.get(key) ?? [];
              const isToday = key === todayKey;
              const isSelected = key === selectedDay;
              const dayNumber = Number(key.slice(8, 10));

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedDay(key)}
                  className={cn(
                    "flex min-h-[72px] flex-col rounded-[var(--radius-sm)] border p-1.5 text-left transition-colors sm:min-h-[92px]",
                    inMonth ? "bg-surface" : "bg-muted/40 text-muted-foreground",
                    isSelected
                      ? "border-primary ring-1 ring-primary/40"
                      : "border-border hover:border-border-strong",
                    isToday && !isSelected && "border-accent"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium",
                        isToday && "bg-primary text-primary-foreground",
                        !isToday && inMonth && "text-text-primary",
                        !isToday && !inMonth && "text-muted-foreground"
                      )}
                    >
                      {dayNumber}
                    </span>
                    {items.length > 0 && (
                      <span className="text-[10px] font-medium text-muted-foreground sm:hidden">
                        {items.length}
                      </span>
                    )}
                  </div>

                  {/* Mobile dots */}
                  {items.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1 sm:hidden">
                      {items.slice(0, 4).map((r) => (
                        <span
                          key={r.id}
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            r.status === "CANCELLED" || r.status === "NO_SHOW"
                              ? "bg-muted-foreground/50"
                              : r.type === "STAY"
                                ? "bg-primary"
                                : "bg-accent"
                          )}
                        />
                      ))}
                    </div>
                  )}

                  {/* Desktop compact chips */}
                  <div className="mt-1 hidden w-full space-y-1 sm:block">
                    {items.slice(0, 2).map((r) => {
                      const isInactive = r.status === "CANCELLED" || r.status === "NO_SHOW";
                      const title =
                        r.type === "STAY"
                          ? r.room?.name || `${r.guest.firstName} ${r.guest.lastName}`
                          : r.eventName || r.eventSpace?.name || `${r.guest.firstName} ${r.guest.lastName}`;
                      return (
                        <div
                          key={r.id}
                          className={cn(
                            "truncate rounded px-1.5 py-0.5 text-[10px] font-medium leading-tight",
                            isInactive
                              ? "bg-muted text-muted-foreground line-through"
                              : r.type === "STAY"
                                ? "bg-primary/12 text-primary"
                                : "bg-accent/20 text-accent-foreground"
                          )}
                          title={`${r.code} · ${r.guest.firstName} ${r.guest.lastName}`}
                        >
                          {r.type === "EVENT" && r.eventStart ? `${r.eventStart} ` : ""}
                          {title}
                        </div>
                      );
                    })}
                    {items.length > 2 && (
                      <div className="px-1 text-[10px] font-medium text-muted-foreground">
                        +{items.length - 2}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-primary" />
              {t("reservations.stays")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-accent" />
              {t("reservations.events")}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              {formatDateKeyLabel(selectedDay, locale, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </CardTitle>
            <p className="text-xs text-text-secondary">
              {selectedReservations.length === 0
                ? t("reservations.noEventsOrStays")
                : `${selectedReservations.length} ${t("analytics.reservations").toLowerCase()}`}
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={() => onCreateForDate(selectedDay)}>
            <CalendarPlus className="h-3.5 w-3.5" /> {t("common.add")}
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {selectedReservations.length === 0 ? (
            <p className="py-4 text-center text-sm text-text-secondary">
              {t("reservations.noEventsOrStays")}
            </p>
          ) : (
            selectedReservations.map((r) => (
              <Link
                key={r.id}
                href={`/reservations/${r.id}`}
                className="block rounded-[var(--radius-md)] border border-border p-3 transition-colors hover:border-primary/40 hover:bg-muted/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {r.type === "STAY" ? (
                        <BedDouble className="h-3.5 w-3.5 shrink-0 text-primary" />
                      ) : (
                        <PartyPopper className="h-3.5 w-3.5 shrink-0 text-accent-dark" />
                      )}
                      <p className="truncate text-sm font-medium text-text-primary">
                        {r.guest.firstName} {r.guest.lastName}
                      </p>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-text-secondary">
                      {r.type === "STAY"
                        ? `${r.room?.name ?? "—"} · ${r.checkIn ? formatTunisDateKey(r.checkIn) : "—"} → ${r.checkOut ? formatTunisDateKey(r.checkOut) : "—"}`
                        : `${r.eventSpace?.name ?? "—"} · ${r.eventStart ?? "—"}–${r.eventEnd ?? "—"}`}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{r.code}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={reservationStatusVariant[r.status]}>
                      {reservationStatusLabel(dict, r.status)}
                    </Badge>
                    <Badge variant={paymentStatusVariant[r.paymentStatus]}>
                      {paymentStatusLabel(dict, r.paymentStatus)}
                    </Badge>
                  </div>
                  <span className="text-xs font-medium text-text-primary">
                    {formatCurrency(r.totalAmount, settings.currency, language)}
                  </span>
                </div>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

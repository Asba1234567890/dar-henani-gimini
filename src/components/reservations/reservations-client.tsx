"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Search, CalendarPlus, Table2, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CreateReservationDialog } from "@/components/reservations/create-reservation-dialog";
import { ReservationsCalendar } from "@/components/reservations/reservations-calendar";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import { formatTunisDateKey, tunisTodayISO } from "@/lib/dates";
import {
  reservationStatusLabel,
  reservationStatusVariant,
  paymentStatusLabel,
  paymentStatusVariant,
} from "@/lib/status";
import { useI18n } from "@/lib/i18n/provider";
import { usePropertySettings } from "@/components/providers/session-provider";
import type { listReservations } from "@/lib/reservation-list";

export type ReservationListItem = Awaited<ReturnType<typeof listReservations>>[number];

const FILTERS = ["All", "Today", "Upcoming", "Stays", "Events", "Cancelled"] as const;
type Filter = (typeof FILTERS)[number];
type ViewMode = "table" | "calendar";

export function ReservationsClient({ reservations }: { reservations: ReservationListItem[] }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { t, dict, language } = useI18n();
  const settings = usePropertySettings();
  const [filter, setFilter] = useState<Filter>("All");
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    searchParams.get("view") === "calendar" ? "calendar" : "table"
  );
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(() => searchParams.get("create") === "1");
  const [createInitialDate, setCreateInitialDate] = useState<string | undefined>(undefined);

  const FILTER_LABELS: Record<Filter, string> = {
    All: t("reservations.all"),
    Today: t("common.today"),
    Upcoming: t("reservations.upcoming"),
    Stays: t("reservations.stays"),
    Events: t("reservations.events"),
    Cancelled: t("enums.reservationStatus.CANCELLED"),
  };

  useEffect(() => {
    if (searchParams.get("create") === "1") {
      router.replace("/reservations");
    }
  }, [searchParams, router]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const todayKey = useMemo(() => tunisTodayISO(), []);

  const filtered = useMemo(() => {
    let list = reservations;
    switch (filter) {
      case "Today":
        list = list.filter((r) => {
          const d = r.type === "STAY" ? r.checkIn : r.eventDate;
          if (!d) return false;
          if (r.type === "STAY" && r.checkOut) {
            const ciKey = formatTunisDateKey(r.checkIn!);
            const coKey = formatTunisDateKey(r.checkOut);
            return ciKey <= todayKey && coKey > todayKey && r.status !== "CANCELLED" && r.status !== "NO_SHOW";
          }
          return formatTunisDateKey(d) === todayKey && r.status !== "CANCELLED" && r.status !== "NO_SHOW";
        });
        break;
      case "Upcoming":
        list = list.filter((r) => {
          const d = r.type === "STAY" ? r.checkIn : r.eventDate;
          if (!d) return false;
          return formatTunisDateKey(d) > todayKey && r.status !== "CANCELLED" && r.status !== "NO_SHOW";
        });
        break;
      case "Stays":
        list = list.filter((r) => r.type === "STAY");
        break;
      case "Events":
        list = list.filter((r) => r.type === "EVENT");
        break;
      case "Cancelled":
        list = list.filter((r) => r.status === "CANCELLED" || r.status === "NO_SHOW");
        break;
    }
    if (debouncedQuery.trim()) {
      const q = debouncedQuery.trim().toLowerCase();
      list = list.filter(
        (r) =>
          `${r.guest.firstName} ${r.guest.lastName}`.toLowerCase().includes(q) ||
          r.guest.phone?.toLowerCase().includes(q) ||
          r.code.toLowerCase().includes(q) ||
          r.eventName?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [reservations, filter, debouncedQuery, todayKey]);

  const fmtCurrency = (n: number) => formatCurrency(n, settings.currency, language);
  const fmtDate = (d: Date | string | null | undefined) => (d ? formatDate(d, {}, language) : "—");

  function openCreateForDate(dateKey?: string) {
    setCreateInitialDate(dateKey);
    setCreateOpen(true);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
          <TabsList className="flex-wrap">
            {FILTERS.map((f) => (
              <TabsTrigger key={f} value={f}>
                {FILTER_LABELS[f]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder={t("reservations.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="inline-flex rounded-[var(--radius-sm)] border border-border bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium transition-colors",
                viewMode === "table"
                  ? "bg-primary text-primary-foreground"
                  : "text-text-secondary hover:text-text-primary"
              )}
            >
              <Table2 className="h-3.5 w-3.5" /> {t("reservations.tableView")}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium transition-colors",
                viewMode === "calendar"
                  ? "bg-primary text-primary-foreground"
                  : "text-text-secondary hover:text-text-primary"
              )}
            >
              <CalendarDays className="h-3.5 w-3.5" /> {t("reservations.calendarView")}
            </button>
          </div>

          <Button onClick={() => openCreateForDate()} className="w-full sm:hidden">
            <CalendarPlus className="h-4 w-4" /> {t("reservations.newReservation")}
          </Button>
        </div>
      </div>

      {viewMode === "calendar" ? (
        <ReservationsCalendar
          reservations={filtered}
          onCreateForDate={(dateKey) => openCreateForDate(dateKey)}
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            {filtered.length === 0 ? (
              <EmptyState
                className="border-none"
                title={t("reservations.noResults")}
                description={
                  reservations.length === 0
                    ? t("dashboard.noReservationsYetDesc")
                    : t("reservations.tryAdjustingFilters")
                }
                action={
                  reservations.length === 0 ? (
                    <Button onClick={() => openCreateForDate()}>{t("dashboard.createReservation")}</Button>
                  ) : undefined
                }
              />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>{t("reservations.tableCode")}</TH>
                    <TH>{t("reservations.tableType")}</TH>
                    <TH>{t("reservations.tableGuest")}</TH>
                    <TH>{t("reservations.tableDates")}</TH>
                    <TH>{t("reservations.tableRoomOrSpace")}</TH>
                    <TH>{t("reservations.tableTotal")}</TH>
                    <TH>{t("reservations.amountPaid")}</TH>
                    <TH>{t("reservations.remaining")}</TH>
                    <TH>{t("dashboard.tablePayment")}</TH>
                    <TH>{t("reservations.tableStatus")}</TH>
                  </TR>
                </THead>
                <TBody>
                  {filtered.map((r) => (
                    <TR key={r.id}>
                      <TD className="font-mono text-xs text-muted-foreground">
                        <Link href={`/reservations/${r.id}`} className="hover:text-primary">
                          {r.code}
                        </Link>
                      </TD>
                      <TD>
                        <Badge variant={r.type === "STAY" ? "primary" : "accent"}>
                          {r.type === "STAY" ? t("reservations.stay") : t("reservations.event")}
                        </Badge>
                      </TD>
                      <TD>
                        <Link href={`/reservations/${r.id}`} className="font-medium hover:text-primary">
                          {r.guest.firstName} {r.guest.lastName}
                        </Link>
                      </TD>
                      <TD className="whitespace-nowrap text-xs">
                        {r.type === "STAY"
                          ? `${fmtDate(r.checkIn)} → ${fmtDate(r.checkOut)}`
                          : `${fmtDate(r.eventDate)}${r.eventStart ? ` · ${r.eventStart}–${r.eventEnd ?? ""}` : ""}`}
                      </TD>
                      <TD>{r.type === "STAY" ? r.room?.name ?? "—" : r.eventSpace?.name ?? "—"}</TD>
                      <TD>{fmtCurrency(r.totalAmount)}</TD>
                      <TD className="text-success">{fmtCurrency(r.amountPaid)}</TD>
                      <TD className={cn(r.remainingAmount > 0 && "font-medium text-error")}>
                        {fmtCurrency(r.remainingAmount)}
                      </TD>
                      <TD>
                        <Badge variant={paymentStatusVariant[r.paymentStatus]}>
                          {paymentStatusLabel(dict, r.paymentStatus)}
                        </Badge>
                      </TD>
                      <TD>
                        <Badge variant={reservationStatusVariant[r.status]}>
                          {reservationStatusLabel(dict, r.status)}
                        </Badge>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <CreateReservationDialog
        open={createOpen}
        onOpenChange={(next) => {
          setCreateOpen(next);
          if (!next) setCreateInitialDate(undefined);
        }}
        initialDate={createInitialDate}
      />
    </div>
  );
}

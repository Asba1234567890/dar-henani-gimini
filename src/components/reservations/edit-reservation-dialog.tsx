"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Select, Label, FieldGroup } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency } from "@/lib/utils";
import { addDaysToKey, diffCalendarDays, formatTunisDateKey } from "@/lib/dates";
import { roundMoney } from "@/lib/status";
import { updateReservation, type UpdateReservationInput } from "@/app/(app)/reservations/actions";
import { useI18n } from "@/lib/i18n/provider";
import { usePropertySettings } from "@/components/providers/session-provider";
import type { BookingSource, EventType } from "@prisma/client";

export type EditableReservation = {
  id: string;
  type: "STAY" | "EVENT";
  source: BookingSource;
  basePrice: number;
  extraCharges: number;
  discount: number;
  notes: string | null;
  roomId: string | null;
  checkIn: Date | string | null;
  checkOut: Date | string | null;
  adults: number | null;
  children: number | null;
  eventSpaceId: string | null;
  eventType: EventType | null;
  eventName: string | null;
  eventDate: Date | string | null;
  eventStart: string | null;
  eventEnd: string | null;
  guestCount: number | null;
  services: string[];
  guest: {
    firstName: string;
    lastName: string;
    phone: string | null;
    email: string | null;
    idNumber: string | null;
  };
};

type RoomOption = {
  id: string;
  name: string;
  capacity: number;
  pricePerNight: number;
  isAvailable: boolean;
  roomType: { name: string } | null;
};

type EventSpaceOption = {
  id: string;
  name: string;
  capacity: number | null;
  isAvailable: boolean;
};

export function EditReservationDialog({
  open,
  onOpenChange,
  reservation,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  reservation: EditableReservation;
}) {
  const router = useRouter();
  const { t, dict, language } = useI18n();
  const settings = usePropertySettings();
  const [pending, startTransition] = useTransition();

  const SOURCES = Object.entries(dict.enums.bookingSource);
  const EVENT_TYPES = Object.entries(dict.enums.eventType);
  const SERVICE_OPTIONS = [
    { value: "Catering", label: t("reservations.serviceCatering") },
    { value: "Decoration", label: t("reservations.serviceDecoration") },
    { value: "Music", label: t("reservations.serviceMusic") },
    { value: "Photography", label: t("reservations.servicePhotography") },
    { value: "Other", label: t("reservations.serviceOther") },
  ];

  // Guest
  const [firstName, setFirstName] = useState(reservation.guest.firstName);
  const [lastName, setLastName] = useState(reservation.guest.lastName);
  const [phone, setPhone] = useState(reservation.guest.phone ?? "");
  const [email, setEmail] = useState(reservation.guest.email ?? "");
  const [idNumber, setIdNumber] = useState(reservation.guest.idNumber ?? "");

  // Stay
  const [checkIn, setCheckIn] = useState(reservation.checkIn ? formatTunisDateKey(reservation.checkIn) : "");
  const [checkOut, setCheckOut] = useState(reservation.checkOut ? formatTunisDateKey(reservation.checkOut) : "");
  const [roomId, setRoomId] = useState(reservation.roomId ?? "");
  const [adults, setAdults] = useState(reservation.adults ?? 1);
  const [children, setChildren] = useState(reservation.children ?? 0);
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  // Event
  const [eventType, setEventType] = useState<EventType>(reservation.eventType ?? "WEDDING");
  const [eventName, setEventName] = useState(reservation.eventName ?? "");
  const [eventDate, setEventDate] = useState(reservation.eventDate ? formatTunisDateKey(reservation.eventDate) : "");
  const [eventStart, setEventStart] = useState(reservation.eventStart ?? "18:00");
  const [eventEnd, setEventEnd] = useState(reservation.eventEnd ?? "23:00");
  const [guestCount, setGuestCount] = useState(reservation.guestCount ?? 20);
  const [eventSpaceId, setEventSpaceId] = useState(reservation.eventSpaceId ?? "");
  const [services, setServices] = useState<string[]>(reservation.services);
  const [eventSpaces, setEventSpaces] = useState<EventSpaceOption[]>([]);
  const [loadingSpaces, setLoadingSpaces] = useState(false);

  // Pricing & notes
  const [source, setSource] = useState<BookingSource>(reservation.source);
  const [basePrice, setBasePrice] = useState(reservation.basePrice);
  const [extraCharges, setExtraCharges] = useState(reservation.extraCharges);
  const [discount, setDiscount] = useState(reservation.discount);
  const [notes, setNotes] = useState(reservation.notes ?? "");

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setFirstName(reservation.guest.firstName);
      setLastName(reservation.guest.lastName);
      setPhone(reservation.guest.phone ?? "");
      setEmail(reservation.guest.email ?? "");
      setIdNumber(reservation.guest.idNumber ?? "");
      setCheckIn(reservation.checkIn ? formatTunisDateKey(reservation.checkIn) : "");
      setCheckOut(reservation.checkOut ? formatTunisDateKey(reservation.checkOut) : "");
      setRoomId(reservation.roomId ?? "");
      setAdults(reservation.adults ?? 1);
      setChildren(reservation.children ?? 0);
      setEventType(reservation.eventType ?? "WEDDING");
      setEventName(reservation.eventName ?? "");
      setEventDate(reservation.eventDate ? formatTunisDateKey(reservation.eventDate) : "");
      setEventStart(reservation.eventStart ?? "18:00");
      setEventEnd(reservation.eventEnd ?? "23:00");
      setGuestCount(reservation.guestCount ?? 20);
      setEventSpaceId(reservation.eventSpaceId ?? "");
      setServices(reservation.services);
      setSource(reservation.source);
      setBasePrice(reservation.basePrice);
      setExtraCharges(reservation.extraCharges);
      setDiscount(reservation.discount);
      setNotes(reservation.notes ?? "");
    }
  }

  const nights = useMemo(() => {
    if (!checkIn || !checkOut) return 0;
    const d = diffCalendarDays(checkIn, checkOut);
    return d > 0 ? d : 0;
  }, [checkIn, checkOut]);

  const eventTimeValid = Boolean(eventStart && eventEnd && eventEnd > eventStart);
  const total = roundMoney(Math.max(basePrice + extraCharges - discount, 0));

  useEffect(() => {
    if (!open || reservation.type !== "STAY") return;
    if (!checkIn || !checkOut || nights <= 0) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- refresh room availability excluding current reservation
    setLoadingRooms(true);
    fetch(
      `/api/rooms/available?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}&excludeId=${encodeURIComponent(reservation.id)}`,
      { signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed"))))
      .then((data) => {
        const fetched: RoomOption[] = data.rooms ?? [];
        setRooms(fetched);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRooms(false);
      });
    return () => controller.abort();
  }, [open, reservation.type, reservation.id, checkIn, checkOut, nights]);

  useEffect(() => {
    if (!open || reservation.type !== "EVENT") return;
    if (!eventDate || !eventTimeValid) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- refresh space availability excluding current reservation
    setLoadingSpaces(true);
    fetch(
      `/api/event-spaces/available?date=${encodeURIComponent(eventDate)}&start=${encodeURIComponent(eventStart)}&end=${encodeURIComponent(eventEnd)}&excludeId=${encodeURIComponent(reservation.id)}`,
      { signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed"))))
      .then((data) => {
        const fetched: EventSpaceOption[] = data.spaces ?? [];
        setEventSpaces(fetched);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSpaces(false);
      });
    return () => controller.abort();
  }, [open, reservation.type, reservation.id, eventDate, eventStart, eventEnd, eventTimeValid]);

  const canSave =
    Boolean(firstName.trim() && lastName.trim()) &&
    basePrice >= 0 &&
    extraCharges >= 0 &&
    discount >= 0 &&
    (reservation.type === "STAY"
      ? Boolean(roomId && nights > 0)
      : Boolean(eventSpaceId && eventDate && eventTimeValid && guestCount >= 1));

  function handleSave() {
    if (pending || !canSave) return;
    startTransition(async () => {
      const guest = { firstName, lastName, phone, email, idNumber };
      const payload: UpdateReservationInput =
        reservation.type === "STAY"
          ? {
              type: "STAY",
              guest,
              source,
              basePrice,
              extraCharges,
              discount,
              notes,
              roomId,
              checkIn: new Date(checkIn).toISOString(),
              checkOut: new Date(checkOut).toISOString(),
              adults,
              children,
            }
          : {
              type: "EVENT",
              guest,
              source,
              basePrice,
              extraCharges,
              discount,
              notes,
              eventType,
              eventName,
              eventSpaceId,
              eventDate: new Date(eventDate).toISOString(),
              eventStart,
              eventEnd,
              guestCount,
              services,
            };

      const result = await updateReservation(reservation.id, payload);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t("reservations.reservationUpdated"));
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t("reservations.editReservation")}</DialogTitle>
          <DialogDescription>{t("reservations.editReservationDesc")}</DialogDescription>
        </DialogHeader>

        <div className="max-h-[70vh] space-y-6 overflow-y-auto px-6 py-2">
          {/* Guest details */}
          <div className="space-y-3">
            <h3 className="text-sm font-medium text-text-primary">{t("reservations.guestInformation")}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldGroup>
                <Label>{t("reservations.firstName")}</Label>
                <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </FieldGroup>
              <FieldGroup>
                <Label>{t("reservations.lastName")}</Label>
                <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </FieldGroup>
              <FieldGroup>
                <Label>{t("reservations.phone")}</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+216 ..." />
              </FieldGroup>
              <FieldGroup>
                <Label>{t("reservations.email")}</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </FieldGroup>
              <FieldGroup>
                <Label>{t("reservations.idNumber")}</Label>
                <Input value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
              </FieldGroup>
              <FieldGroup>
                <Label>{t("reservations.bookingSource")}</Label>
                <Select value={source} onChange={(e) => setSource(e.target.value as BookingSource)}>
                  {SOURCES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              </FieldGroup>
            </div>
          </div>

          {/* Stay or Event details */}
          {reservation.type === "STAY" ? (
            <div className="space-y-3 border-t border-border pt-4">
              <h3 className="text-sm font-medium text-text-primary">{t("reservations.stayDetails")}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldGroup>
                  <Label>{t("reservations.checkIn")}</Label>
                  <Input
                    type="date"
                    value={checkIn}
                    onChange={(e) => {
                      const nextIn = e.target.value;
                      setCheckIn(nextIn);
                      if (nextIn && checkOut && nextIn >= checkOut) {
                        setCheckOut(addDaysToKey(nextIn, 1));
                      }
                    }}
                  />
                </FieldGroup>
                <FieldGroup>
                  <Label>{t("reservations.checkOut")}</Label>
                  <Input type="date" value={checkOut} min={checkIn} onChange={(e) => setCheckOut(e.target.value)} />
                </FieldGroup>
                <FieldGroup>
                  <Label>{t("reservations.adults")}</Label>
                  <Input type="number" min={1} value={adults} onChange={(e) => setAdults(Number(e.target.value))} />
                </FieldGroup>
                <FieldGroup>
                  <Label>{t("reservations.children")}</Label>
                  <Input type="number" min={0} value={children} onChange={(e) => setChildren(Number(e.target.value))} />
                </FieldGroup>
              </div>
              <div>
                <Label>{t("reservations.room")}</Label>
                {loadingRooms ? (
                  <div className="flex items-center gap-2 py-3 text-xs text-text-secondary">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("common.checkingAvailability")}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {rooms.map((rm) => (
                      <button
                        key={rm.id}
                        type="button"
                        disabled={!rm.isAvailable}
                        onClick={() => setRoomId(rm.id)}
                        className={cn(
                          "flex items-center justify-between rounded-[var(--radius-sm)] border px-3 py-2 text-left text-sm transition-colors",
                          !rm.isAvailable && "cursor-not-allowed opacity-40",
                          roomId === rm.id ? "border-primary bg-primary/5" : "border-border hover:border-border-strong"
                        )}
                      >
                        <span className="font-medium text-text-primary">{rm.name}</span>
                        {!rm.isAvailable && <Badge variant="error">{t("reservations.booked")}</Badge>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 border-t border-border pt-4">
              <h3 className="text-sm font-medium text-text-primary">{t("reservations.eventDetailsTitle")}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldGroup>
                  <Label>{t("reservations.eventType")}</Label>
                  <Select value={eventType} onChange={(e) => setEventType(e.target.value as EventType)}>
                    {EVENT_TYPES.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </Select>
                </FieldGroup>
                <FieldGroup>
                  <Label>{t("reservations.eventName")}</Label>
                  <Input value={eventName} onChange={(e) => setEventName(e.target.value)} />
                </FieldGroup>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <FieldGroup>
                  <Label>{t("reservations.date")}</Label>
                  <Input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
                </FieldGroup>
                <FieldGroup>
                  <Label>{t("reservations.startTime")}</Label>
                  <Input type="time" value={eventStart} onChange={(e) => setEventStart(e.target.value)} />
                </FieldGroup>
                <FieldGroup>
                  <Label>{t("reservations.endTime")}</Label>
                  <Input type="time" value={eventEnd} onChange={(e) => setEventEnd(e.target.value)} />
                </FieldGroup>
              </div>
              {!eventTimeValid && (
                <p className="text-xs text-error">{t("reservations.invalidEventTimeRange")}</p>
              )}
              <FieldGroup className="max-w-[200px]">
                <Label>{t("reservations.numberOfGuests")}</Label>
                <Input type="number" min={1} value={guestCount} onChange={(e) => setGuestCount(Number(e.target.value))} />
              </FieldGroup>
              <div>
                <Label>{t("reservations.eventSpace")}</Label>
                {loadingSpaces ? (
                  <div className="flex items-center gap-2 py-3 text-xs text-text-secondary">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("common.checkingAvailability")}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {eventSpaces.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        disabled={!sp.isAvailable}
                        onClick={() => setEventSpaceId(sp.id)}
                        className={cn(
                          "flex items-center justify-between rounded-[var(--radius-sm)] border px-3 py-2 text-left text-sm transition-colors",
                          !sp.isAvailable && "cursor-not-allowed opacity-40",
                          eventSpaceId === sp.id
                            ? "border-primary bg-primary/5"
                            : "border-border hover:border-border-strong"
                        )}
                      >
                        <span className="font-medium text-text-primary">{sp.name}</span>
                        {!sp.isAvailable && <Badge variant="error">{t("reservations.booked")}</Badge>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <Label>{t("reservations.optionalServices")}</Label>
                <div className="flex flex-wrap gap-2">
                  {SERVICE_OPTIONS.map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() =>
                        setServices((prev) =>
                          prev.includes(s.value) ? prev.filter((x) => x !== s.value) : [...prev, s.value]
                        )
                      }
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                        services.includes(s.value)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border-strong text-text-secondary hover:bg-muted"
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Pricing & Notes */}
          <div className="space-y-3 border-t border-border pt-4">
            <h3 className="text-sm font-medium text-text-primary">{t("reservations.pricing")}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FieldGroup>
                <Label>{t("reservations.basePrice")}</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={basePrice}
                  onChange={(e) => setBasePrice(Number(e.target.value))}
                />
              </FieldGroup>
              <FieldGroup>
                <Label>{t("reservations.extraCharges")}</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={extraCharges}
                  onChange={(e) => setExtraCharges(Number(e.target.value))}
                />
              </FieldGroup>
              <FieldGroup>
                <Label>{t("reservations.discount")}</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(Number(e.target.value))}
                />
              </FieldGroup>
            </div>
            <div className="flex items-center justify-between rounded-[var(--radius-sm)] bg-muted px-3 py-2 text-sm">
              <span className="text-text-secondary">{t("reservations.totalAmount")}</span>
              <span className="font-medium text-text-primary">
                {formatCurrency(total, settings.currency, language)}
              </span>
            </div>
            <FieldGroup>
              <Label>{t("common.notes")}</Label>
              <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </FieldGroup>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="button" onClick={handleSave} disabled={pending || !canSave}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("reservations.updateReservation")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

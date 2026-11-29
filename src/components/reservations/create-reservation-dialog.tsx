"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BedDouble, PartyPopper, Check, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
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
import { addDaysToKey, diffCalendarDays, tunisTodayISO } from "@/lib/dates";
import { roundMoney } from "@/lib/status";
import { createReservation, type CreateReservationInput } from "@/app/(app)/reservations/actions";
import { useI18n } from "@/lib/i18n/provider";
import { usePropertySettings } from "@/components/providers/session-provider";
import type { BookingSource, EventType, PaymentMethod } from "@prisma/client";

type RoomOption = {
  id: string;
  name: string;
  capacity: number;
  pricePerNight: number;
  status: string;
  isAvailable: boolean;
  roomType: { name: string } | null;
};

type EventSpaceOption = { id: string; name: string; capacity: number | null; isAvailable: boolean };

export function CreateReservationDialog({
  open,
  onOpenChange,
  initialDate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initialDate?: string;
}) {
  const router = useRouter();
  const { t, dict, language } = useI18n();
  const settings = usePropertySettings();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState(0);
  const [resType, setResType] = useState<"STAY" | "EVENT" | null>(null);

  const SOURCES = Object.entries(dict.enums.bookingSource);
  const EVENT_TYPES = Object.entries(dict.enums.eventType);
  const METHODS = Object.entries(dict.enums.paymentMethod);
  const SERVICE_OPTIONS = [
    { value: "Catering", label: t("reservations.serviceCatering") },
    { value: "Decoration", label: t("reservations.serviceDecoration") },
    { value: "Music", label: t("reservations.serviceMusic") },
    { value: "Photography", label: t("reservations.servicePhotography") },
    { value: "Other", label: t("reservations.serviceOther") },
  ];

  const defaultDate = initialDate || tunisTodayISO();

  // Stay state
  const [checkIn, setCheckIn] = useState(defaultDate);
  const [checkOut, setCheckOut] = useState(() => addDaysToKey(defaultDate, 1));
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [roomId, setRoomId] = useState<string>("");
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);

  // Event state
  const [eventType, setEventType] = useState("WEDDING");
  const [eventName, setEventName] = useState("");
  const [eventDate, setEventDate] = useState(defaultDate);
  const [eventStart, setEventStart] = useState("18:00");
  const [eventEnd, setEventEnd] = useState("23:00");
  const [guestCount, setGuestCount] = useState(20);
  const [eventSpaces, setEventSpaces] = useState<EventSpaceOption[]>([]);
  const [loadingSpaces, setLoadingSpaces] = useState(false);
  const [eventSpaceId, setEventSpaceId] = useState<string>("");
  const [services, setServices] = useState<string[]>([]);

  // Guest
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [source, setSource] = useState("DIRECT");

  // Pricing
  const [pricePerNight, setPricePerNight] = useState(0);
  const [basePrice, setBasePrice] = useState(0);
  const [extraCharges, setExtraCharges] = useState(0);
  const [discount, setDiscount] = useState(0);

  // Payment
  const [depositAmount, setDepositAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [notes, setNotes] = useState("");

  // Sync dates when dialog opens with a specific initialDate (e.g. from Calendar)
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      const target = initialDate || tunisTodayISO();
      setCheckIn(target);
      setCheckOut(addDaysToKey(target, 1));
      setEventDate(target);
    }
  }

  const nights = useMemo(() => {
    if (!checkIn || !checkOut) return 0;
    const diff = diffCalendarDays(checkIn, checkOut);
    return diff > 0 ? diff : 0;
  }, [checkIn, checkOut]);

  const stayBase = roundMoney(pricePerNight * nights);
  const total =
    resType === "STAY"
      ? roundMoney(Math.max(stayBase + extraCharges - discount, 0))
      : roundMoney(Math.max(basePrice + extraCharges - discount, 0));
  const remaining = roundMoney(Math.max(total - depositAmount, 0));
  const eventTimeValid = Boolean(eventStart && eventEnd && eventEnd > eventStart);

  function resetForm() {
    const today = tunisTodayISO();
    setCheckIn(today);
    setCheckOut(addDaysToKey(today, 1));
    setRoomId("");
    setAdults(2);
    setChildren(0);
    setEventType("WEDDING");
    setEventName("");
    setEventDate(today);
    setEventStart("18:00");
    setEventEnd("23:00");
    setGuestCount(20);
    setEventSpaceId("");
    setServices([]);
    setFirstName("");
    setLastName("");
    setPhone("");
    setEmail("");
    setIdNumber("");
    setSource("DIRECT");
    setPricePerNight(0);
    setBasePrice(0);
    setExtraCharges(0);
    setDiscount(0);
    setDepositAmount(0);
    setPaymentMethod("CASH");
    setNotes("");
  }

  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setStep(0);
      setResType(null);
      resetForm();
    }
  }

  useEffect(() => {
    if (!open || resType !== "STAY" || step !== 1) return;
    if (!checkIn || !checkOut || nights <= 0) return;

    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching room availability whenever dates change
    setLoadingRooms(true);
    fetch(`/api/rooms/available?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}`, {
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error("Availability request failed");
        return r.json();
      })
      .then((data) => {
        const fetched: RoomOption[] = data.rooms ?? [];
        setRooms(fetched);
        setRoomId((prev) => {
          if (!prev) return "";
          const stillAvailable = fetched.find((rm) => rm.id === prev && rm.isAvailable);
          return stillAvailable ? prev : "";
        });
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          toast.error(t("common.somethingWentWrong"));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRooms(false);
      });

    return () => controller.abort();
  }, [open, resType, step, checkIn, checkOut, nights, t]);

  useEffect(() => {
    if (!open || resType !== "EVENT" || step !== 1) return;
    if (!eventDate || !eventTimeValid) return;

    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching event space availability whenever date/time changes
    setLoadingSpaces(true);
    fetch(
      `/api/event-spaces/available?date=${encodeURIComponent(eventDate)}&start=${encodeURIComponent(eventStart)}&end=${encodeURIComponent(eventEnd)}`,
      { signal: controller.signal }
    )
      .then((r) => {
        if (!r.ok) throw new Error("Availability request failed");
        return r.json();
      })
      .then((data) => {
        const fetched: EventSpaceOption[] = data.spaces ?? [];
        setEventSpaces(fetched);
        setEventSpaceId((prev) => {
          if (!prev) return "";
          const stillAvailable = fetched.find((sp) => sp.id === prev && sp.isAvailable);
          return stillAvailable ? prev : "";
        });
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          toast.error(t("common.somethingWentWrong"));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSpaces(false);
      });

    return () => controller.abort();
  }, [open, resType, step, eventDate, eventStart, eventEnd, eventTimeValid, t]);

  const stepsForStay = [
    t("reservations.stepType"),
    t("reservations.stepDatesRoom"),
    t("reservations.stepGuest"),
    t("reservations.stepPricingSource"),
    t("reservations.stepPaymentNotes"),
  ];
  const stepsForEvent = [
    t("reservations.stepType"),
    t("reservations.stepEventDetails"),
    t("reservations.stepClient"),
    t("reservations.stepPricingServices"),
    t("reservations.stepPaymentNotes"),
  ];
  const steps = resType === "EVENT" ? stepsForEvent : stepsForStay;

  function canProceed() {
    if (step === 0) return !!resType;
    if (resType === "STAY") {
      if (step === 1) return !!roomId && nights > 0;
      if (step === 2) return !!firstName.trim() && !!lastName.trim();
      if (step === 3) return pricePerNight >= 0 && extraCharges >= 0 && discount >= 0;
    } else {
      if (step === 1) return !!eventSpaceId && !!eventDate && eventTimeValid && guestCount >= 1;
      if (step === 2) return !!firstName.trim() && !!lastName.trim();
      if (step === 3) return basePrice >= 0 && extraCharges >= 0 && discount >= 0;
    }
    return true;
  }

  function handleSubmit() {
    if (pending) return;
    if (depositAmount > total + 0.005) {
      toast.error(t("reservations.depositExceedsTotal"));
      return;
    }
    startTransition(async () => {
      const guest = { firstName, lastName, phone, email, idNumber };
      const payload: CreateReservationInput =
        resType === "STAY"
          ? {
              type: "STAY",
              guest,
              source: source as BookingSource,
              basePrice: stayBase,
              extraCharges,
              discount,
              depositAmount,
              paymentMethod: paymentMethod as PaymentMethod,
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
              source: source as BookingSource,
              basePrice,
              extraCharges,
              discount,
              depositAmount,
              paymentMethod: paymentMethod as PaymentMethod,
              notes,
              eventType: eventType as EventType,
              eventName,
              eventSpaceId,
              eventDate: new Date(eventDate).toISOString(),
              eventStart,
              eventEnd,
              guestCount,
              services,
            };

      try {
        const result = await createReservation(payload);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(t("reservations.createdSuccess", { code: result.code }));
        handleOpenChange(false);
        router.push(`/reservations/${result.id}`);
        router.refresh();
      } catch {
        toast.error(t("common.somethingWentWrong"));
      }
    });
  }

  const isLast = step === steps.length - 1;
  const fmtCurrency = (n: number) => formatCurrency(n, settings.currency, language);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t("reservations.dialogTitle")}</DialogTitle>
          <DialogDescription>{t("reservations.dialogDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 px-6 pb-2">
          {steps.map((label, i) => (
            <div key={label} className="flex items-center gap-2">
              <div
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-medium",
                  i < step
                    ? "bg-primary text-primary-foreground"
                    : i === step
                      ? "bg-primary/15 text-primary"
                      : "bg-muted text-muted-foreground"
                )}
              >
                {i < step ? <Check className="h-3 w-3" /> : i + 1}
              </div>
              <span
                className={cn(
                  "hidden text-xs sm:inline",
                  i === step ? "font-medium text-text-primary" : "text-muted-foreground"
                )}
              >
                {label}
              </span>
              {i < steps.length - 1 && <div className="h-px w-4 bg-border-strong sm:w-6" />}
            </div>
          ))}
        </div>

        <div className="min-h-[320px] px-6 py-2">
          {step === 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setResType("STAY")}
                className={cn(
                  "flex flex-col items-center gap-3 rounded-[var(--radius-md)] border-2 p-8 transition-colors",
                  resType === "STAY" ? "border-primary bg-primary/5" : "border-border hover:border-border-strong"
                )}
              >
                <BedDouble className="h-8 w-8 text-primary" />
                <span className="font-display text-lg">{t("reservations.stay")}</span>
                <span className="text-center text-xs text-text-secondary">{t("reservations.typeStayDesc")}</span>
              </button>
              <button
                type="button"
                onClick={() => setResType("EVENT")}
                className={cn(
                  "flex flex-col items-center gap-3 rounded-[var(--radius-md)] border-2 p-8 transition-colors",
                  resType === "EVENT" ? "border-primary bg-primary/5" : "border-border hover:border-border-strong"
                )}
              >
                <PartyPopper className="h-8 w-8 text-primary" />
                <span className="font-display text-lg">{t("reservations.event")}</span>
                <span className="text-center text-xs text-text-secondary">{t("reservations.typeEventDesc")}</span>
              </button>
            </div>
          )}

          {resType === "STAY" && step === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              </div>
              <p className="text-sm text-text-secondary">
                {nights > 0
                  ? `${nights} ${nights > 1 ? t("reservations.nightsPlural") : t("reservations.nights")}`
                  : t("reservations.selectValidDates")}
              </p>

              <div>
                <Label>{t("reservations.availableRooms")}</Label>
                {loadingRooms ? (
                  <div className="flex items-center gap-2 py-6 text-sm text-text-secondary">
                    <Loader2 className="h-4 w-4 animate-spin" /> {t("common.checkingAvailability")}
                  </div>
                ) : rooms.length === 0 ? (
                  <p className="rounded-[var(--radius-md)] border border-dashed border-border-strong p-4 text-sm text-text-secondary">
                    {t("reservations.noRoomsConfigured")}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {rooms.map((room) => (
                      <button
                        key={room.id}
                        type="button"
                        disabled={!room.isAvailable}
                        onClick={() => {
                          setRoomId(room.id);
                          setPricePerNight(room.pricePerNight);
                        }}
                        className={cn(
                          "flex flex-col gap-1 rounded-[var(--radius-md)] border p-3.5 text-left transition-colors",
                          !room.isAvailable && "cursor-not-allowed opacity-40",
                          roomId === room.id
                            ? "border-primary bg-primary/5"
                            : "border-border hover:border-border-strong"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-text-primary">{room.name}</span>
                          {!room.isAvailable && <Badge variant="error">{t("reservations.booked")}</Badge>}
                        </div>
                        <span className="text-xs text-text-secondary">
                          {room.roomType?.name ?? t("rooms.room")} · {t("reservations.sleeps")} {room.capacity}
                        </span>
                        <span className="text-sm font-medium text-primary">
                          {fmtCurrency(room.pricePerNight)} {t("reservations.perNight")}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {resType === "EVENT" && step === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FieldGroup>
                  <Label>{t("reservations.eventType")}</Label>
                  <Select value={eventType} onChange={(e) => setEventType(e.target.value)}>
                    {EVENT_TYPES.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </Select>
                </FieldGroup>
                <FieldGroup>
                  <Label>{t("reservations.eventName")}</Label>
                  <Input
                    value={eventName}
                    onChange={(e) => setEventName(e.target.value)}
                    placeholder={t("reservations.eventNamePlaceholder")}
                  />
                </FieldGroup>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
                <Input
                  type="number"
                  min={1}
                  value={guestCount}
                  onChange={(e) => setGuestCount(Number(e.target.value))}
                />
              </FieldGroup>

              <div>
                <Label>{t("reservations.eventSpace")}</Label>
                {loadingSpaces ? (
                  <div className="flex items-center gap-2 py-6 text-sm text-text-secondary">
                    <Loader2 className="h-4 w-4 animate-spin" /> {t("common.checkingAvailability")}
                  </div>
                ) : eventSpaces.length === 0 ? (
                  <p className="rounded-[var(--radius-md)] border border-dashed border-border-strong p-4 text-sm text-text-secondary">
                    {t("reservations.noEventSpacesConfigured")}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {eventSpaces.map((space) => (
                      <button
                        key={space.id}
                        type="button"
                        disabled={!space.isAvailable}
                        onClick={() => setEventSpaceId(space.id)}
                        className={cn(
                          "flex flex-col gap-1 rounded-[var(--radius-md)] border p-3.5 text-left transition-colors",
                          !space.isAvailable && "cursor-not-allowed opacity-40",
                          eventSpaceId === space.id
                            ? "border-primary bg-primary/5"
                            : "border-border hover:border-border-strong"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-text-primary">{space.name}</span>
                          {!space.isAvailable && <Badge variant="error">{t("reservations.booked")}</Badge>}
                        </div>
                        {space.capacity && (
                          <span className="text-xs text-text-secondary">
                            {t("reservations.upTo")} {space.capacity} {t("common.guests")}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                {resType === "STAY" && (
                  <div className="grid grid-cols-2 gap-4">
                    <FieldGroup>
                      <Label>{t("reservations.adults")}</Label>
                      <Input
                        type="number"
                        min={1}
                        value={adults}
                        onChange={(e) => setAdults(Number(e.target.value))}
                      />
                    </FieldGroup>
                    <FieldGroup>
                      <Label>{t("reservations.children")}</Label>
                      <Input
                        type="number"
                        min={0}
                        value={children}
                        onChange={(e) => setChildren(Number(e.target.value))}
                      />
                    </FieldGroup>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <FieldGroup className="max-w-xs">
                <Label>{t("reservations.bookingSource")}</Label>
                <Select value={source} onChange={(e) => setSource(e.target.value)}>
                  {SOURCES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              </FieldGroup>

              {resType === "STAY" ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FieldGroup>
                    <Label>{t("reservations.pricePerNight")}</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={pricePerNight}
                      onChange={(e) => setPricePerNight(Number(e.target.value))}
                    />
                  </FieldGroup>
                  <FieldGroup>
                    <Label>{t("reservations.nightsLabel")}</Label>
                    <Input value={nights} disabled />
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
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                      <Label>{t("reservations.extraServicesCost")}</Label>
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

              <div className="rounded-[var(--radius-md)] bg-muted p-4 text-sm">
                <div className="flex justify-between py-0.5">
                  <span className="text-text-secondary">{t("reservations.subtotal")}</span>
                  <span>{fmtCurrency(resType === "STAY" ? stayBase : basePrice)}</span>
                </div>
                <div className="flex justify-between py-0.5">
                  <span className="text-text-secondary">{t("reservations.extraCharges")}</span>
                  <span>+ {fmtCurrency(extraCharges)}</span>
                </div>
                <div className="flex justify-between py-0.5">
                  <span className="text-text-secondary">{t("reservations.discount")}</span>
                  <span>- {fmtCurrency(discount)}</span>
                </div>
                <div className="mt-1 flex justify-between border-t border-border-strong pt-1.5 font-medium text-text-primary">
                  <span>{t("common.total")}</span>
                  <span>{fmtCurrency(total)}</span>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FieldGroup>
                  <Label>{t("reservations.totalAmount")}</Label>
                  <Input value={fmtCurrency(total)} disabled />
                </FieldGroup>
                <FieldGroup>
                  <div className="flex items-center justify-between gap-2">
                    <Label>{t("reservations.depositAmountPaid")}</Label>
                    {settings.defaultDepositPercent > 0 && total > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDepositAmount(roundMoney((total * settings.defaultDepositPercent) / 100))
                        }
                        className="text-[11px] font-medium text-primary hover:underline"
                      >
                        {t("reservations.applyDefaultDeposit", { percent: settings.defaultDepositPercent })}
                      </button>
                    )}
                  </div>
                  <Input
                    type="number"
                    min={0}
                    max={total}
                    step="0.01"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(Number(e.target.value))}
                  />
                </FieldGroup>
                <FieldGroup>
                  <Label>{t("reservations.remainingBalance")}</Label>
                  <Input value={fmtCurrency(remaining)} disabled />
                </FieldGroup>
                <FieldGroup>
                  <Label>{t("reservations.paymentMethod")}</Label>
                  <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    {METHODS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </Select>
                </FieldGroup>
              </div>
              <FieldGroup>
                <Label>{t("common.notes")}</Label>
                <Textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t("reservations.notesPlaceholder")}
                />
              </FieldGroup>
            </div>
          )}
        </div>

        <DialogFooter>
          {step > 0 && (
            <Button type="button" variant="outline" onClick={() => setStep((s) => s - 1)} disabled={pending}>
              <ChevronLeft className="h-4 w-4" /> {t("common.back")}
            </Button>
          )}
          {!isLast ? (
            <Button type="button" onClick={() => setStep((s) => s + 1)} disabled={!canProceed()}>
              {t("common.next")} <ChevronRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="button" onClick={handleSubmit} disabled={pending}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("reservations.createReservationButton")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Select, Label, FieldGroup, Textarea } from "@/components/ui/input";
import { addPayment } from "@/app/(app)/reservations/actions";
import { formatCurrency } from "@/lib/utils";
import { useI18n } from "@/lib/i18n/provider";
import { usePropertySettings } from "@/components/providers/session-provider";
import type { PaymentMethod } from "@prisma/client";

type DueReservation = {
  id: string;
  code: string;
  remainingAmount: number;
  guest: { firstName: string; lastName: string };
};

export function RecordPaymentDialog({
  open,
  onOpenChange,
  dueReservations,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  dueReservations: DueReservation[];
}) {
  const router = useRouter();
  const { t, dict, language } = useI18n();
  const settings = usePropertySettings();
  const [pending, startTransition] = useTransition();
  const [reservationId, setReservationId] = useState(dueReservations[0]?.id ?? "");
  const [amount, setAmount] = useState(dueReservations[0]?.remainingAmount ?? 0);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [note, setNote] = useState("");
  const [prevOpen, setPrevOpen] = useState(open);

  const selected = useMemo(
    () => dueReservations.find((r) => r.id === reservationId),
    [dueReservations, reservationId]
  );

  // Reset to a valid active reservation whenever dialog opens or the selected ID is no longer due.
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      const first = dueReservations[0];
      setReservationId(first?.id ?? "");
      setAmount(first?.remainingAmount ?? 0);
      setMethod("CASH");
      setNote("");
    }
  } else if (open && dueReservations.length > 0 && !selected) {
    const first = dueReservations[0];
    setReservationId(first.id);
    setAmount(first.remainingAmount);
  }

  function handleSubmit() {
    if (!selected) return;
    startTransition(async () => {
      const result = await addPayment(selected.id, amount, method, note);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t("reservations.paymentRecorded"));
      onOpenChange(false);
      router.refresh();
    });
  }

  if (dueReservations.length === 0) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{t("reservations.recordPayment")}</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-6 text-sm text-text-secondary">{t("finance.noOutstandingReservations")}</div>
          <DialogFooter>
            <Button type="button" onClick={() => onOpenChange(false)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  const maxAmount = selected?.remainingAmount ?? 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{t("reservations.recordPayment")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 px-6 py-2">
          <FieldGroup>
            <Label>{t("finance.tableReservation")}</Label>
            <Select
              value={selected?.id ?? ""}
              onChange={(e) => {
                setReservationId(e.target.value);
                const r = dueReservations.find((x) => x.id === e.target.value);
                setAmount(r?.remainingAmount ?? 0);
              }}
            >
              {dueReservations.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.guest.firstName} {r.guest.lastName} ({t("finance.due")}{" "}
                  {formatCurrency(r.remainingAmount, settings.currency, language)})
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup>
            <Label>{t("finance.amount")}</Label>
            <Input
              type="number"
              min={0}
              max={maxAmount}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
            />
          </FieldGroup>
          <FieldGroup>
            <Label>{t("reservations.paymentMethod")}</Label>
            <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {Object.entries(dict.enums.paymentMethod).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup>
            <Label>
              {t("reservations.note")} ({t("common.optional")})
            </Label>
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </FieldGroup>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={pending || !selected || amount <= 0 || amount > maxAmount + 0.005}
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("reservations.recordPayment")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

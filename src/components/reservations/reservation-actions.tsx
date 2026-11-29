"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  LogIn,
  LogOut,
  Ban,
  Wallet,
  Printer,
  Loader2,
  Pencil,
  CheckCircle2,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { AddPaymentDialog } from "@/components/reservations/add-payment-dialog";
import {
  EditReservationDialog,
  type EditableReservation,
} from "@/components/reservations/edit-reservation-dialog";
import { updateReservationStatus } from "@/app/(app)/reservations/actions";
import { useI18n } from "@/lib/i18n/provider";
import { MONEY_EPSILON } from "@/lib/status";
import type { ReservationStatus } from "@prisma/client";

type ActionableStatus =
  | "CONFIRMED"
  | "PENDING"
  | "CHECKED_IN"
  | "CHECKED_OUT"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW";

type ConfirmConfig = {
  status: ActionableStatus;
  title: string;
  description?: string;
  destructive?: boolean;
};

export function ReservationActions({
  reservation,
  status,
  remainingAmount,
  isPastEvent,
}: {
  reservation: EditableReservation;
  status: ReservationStatus;
  remainingAmount: number;
  isPastEvent: boolean;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmConfig | null>(null);

  function executeStatusChange(next: ActionableStatus) {
    startTransition(async () => {
      const result = await updateReservationStatus(reservation.id, next);
      setConfirmAction(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t("reservations.reservationUpdated"));
      router.refresh();
    });
  }

  const isStay = reservation.type === "STAY";
  const isEvent = reservation.type === "EVENT";
  const canPay =
    status !== "CANCELLED" && status !== "NO_SHOW" && remainingAmount > MONEY_EPSILON;
  const canConfirm = status === "PENDING";
  const canCheckIn = isStay && (status === "CONFIRMED" || status === "PENDING");
  const canCheckOut = isStay && status === "CHECKED_IN";
  const canMarkCompleted =
    isEvent && (status === "CONFIRMED" || status === "PENDING" || status === "CHECKED_IN");
  const canNoShow = status === "CONFIRMED" || status === "PENDING";
  const canCancel =
    status === "CONFIRMED" ||
    status === "PENDING" ||
    status === "CHECKED_IN" ||
    (isEvent && status === "COMPLETED" && !isPastEvent);

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Button type="button" variant="outline" onClick={() => setEditOpen(true)}>
        <Pencil className="h-4 w-4" /> {t("common.edit")}
      </Button>

      {canPay && (
        <Button type="button" variant="accent" onClick={() => setPaymentOpen(true)}>
          <Wallet className="h-4 w-4" /> {t("reservations.addPayment")}
        </Button>
      )}

      {canConfirm && (
        <Button
          type="button"
          variant="outline"
          onClick={() => executeStatusChange("CONFIRMED")}
          disabled={pending}
        >
          <CheckCircle2 className="h-4 w-4" /> {t("reservations.confirmReservation")}
        </Button>
      )}

      {canCheckIn && (
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setConfirmAction({
              status: "CHECKED_IN",
              title: t("reservations.checkInAction"),
              description: t("reservations.checkInConfirm"),
            })
          }
          disabled={pending}
        >
          <LogIn className="h-4 w-4" /> {t("reservations.checkInAction")}
        </Button>
      )}

      {canCheckOut && (
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setConfirmAction({
              status: "CHECKED_OUT",
              title: t("reservations.checkOutAction"),
              description: t("reservations.checkOutConfirm"),
            })
          }
          disabled={pending}
        >
          <LogOut className="h-4 w-4" /> {t("reservations.checkOutAction")}
        </Button>
      )}

      {canMarkCompleted && (
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setConfirmAction({
              status: "COMPLETED",
              title: t("reservations.markCompleted"),
              description: t("reservations.completeConfirm"),
            })
          }
          disabled={pending}
        >
          <CheckCircle2 className="h-4 w-4" /> {t("reservations.markCompleted")}
        </Button>
      )}

      {canNoShow && (
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setConfirmAction({
              status: "NO_SHOW",
              title: t("reservations.markNoShow"),
              description: t("reservations.noShowConfirm"),
              destructive: true,
            })
          }
          disabled={pending}
        >
          <UserX className="h-4 w-4" /> {t("reservations.markNoShow")}
        </Button>
      )}

      {canCancel && (
        <Button
          type="button"
          variant="destructive"
          onClick={() =>
            setConfirmAction({
              status: "CANCELLED",
              title: t("reservations.cancelReservation"),
              description: t("reservations.cancelConfirmDesc"),
              destructive: true,
            })
          }
          disabled={pending}
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}{" "}
          {t("reservations.cancel")}
        </Button>
      )}

      <Button type="button" variant="ghost" onClick={() => window.print()}>
        <Printer className="h-4 w-4" /> {t("reservations.print")}
      </Button>

      <AddPaymentDialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        reservationId={reservation.id}
        remainingAmount={remainingAmount}
      />

      <EditReservationDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        reservation={reservation}
      />

      <Dialog open={!!confirmAction} onOpenChange={(next) => !next && setConfirmAction(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{confirmAction?.title}</DialogTitle>
            {confirmAction?.description && (
              <DialogDescription>{confirmAction.description}</DialogDescription>
            )}
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmAction(null)} disabled={pending}>
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant={confirmAction?.destructive ? "destructive" : "primary"}
              onClick={() => confirmAction && executeStatusChange(confirmAction.status)}
              disabled={pending}
            >
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("common.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

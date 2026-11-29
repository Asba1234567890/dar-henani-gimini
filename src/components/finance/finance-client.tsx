"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Wallet, Receipt, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { RecordPaymentDialog } from "@/components/finance/record-payment-dialog";
import { AddExpenseDialog } from "@/components/finance/add-expense-dialog";
import { deleteExpense } from "@/app/(app)/finance/actions";
import { useI18n } from "@/lib/i18n/provider";

type DueReservation = {
  id: string;
  code: string;
  remainingAmount: number;
  guest: { firstName: string; lastName: string };
};

export function FinanceActions({ dueReservations }: { dueReservations: DueReservation[] }) {
  const { t } = useI18n();
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" onClick={() => setExpenseOpen(true)}>
        <Receipt className="h-4 w-4" /> <span className="hidden sm:inline">{t("finance.addExpense")}</span>
        <span className="sm:hidden">{t("common.add")}</span>
      </Button>
      <Button type="button" onClick={() => setPaymentOpen(true)}>
        <Wallet className="h-4 w-4" /> <span className="hidden sm:inline">{t("reservations.recordPayment")}</span>
        <span className="sm:hidden">{t("reservations.addPayment")}</span>
      </Button>
      <RecordPaymentDialog open={paymentOpen} onOpenChange={setPaymentOpen} dueReservations={dueReservations} />
      <AddExpenseDialog open={expenseOpen} onOpenChange={setExpenseOpen} />
    </div>
  );
}

export function DeleteExpenseButton({ expenseId }: { expenseId: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirmDelete() {
    startTransition(async () => {
      const result = await deleteExpense(expenseId);
      setOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t("finance.expenseDeleted"));
      router.refresh();
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setOpen(true)}
        aria-label={t("finance.deleteExpense")}
        className="h-8 w-8 text-text-secondary hover:text-error"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{t("finance.deleteExpense")}</DialogTitle>
            <DialogDescription>{t("finance.deleteExpenseConfirm")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {t("common.cancel")}
            </Button>
            <Button type="button" variant="destructive" onClick={confirmDelete} disabled={pending}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function BreakdownBar({
  label,
  value,
  total,
  color,
}: {
  label: string;
  value: number;
  total: number;
  color: string;
}) {
  const pct = total > 0 ? Math.min(Math.round((value / total) * 100), 100) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-text-secondary">{label}</span>
        <span className="shrink-0 font-medium text-text-primary">{pct}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

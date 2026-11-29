"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/auth/guards";
import { logAudit } from "@/lib/audit";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { roundMoney } from "@/lib/status";

const expenseSchema = z.object({
  category: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  amount: z.number().finite().positive(),
  date: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid date"),
});

export async function addExpense(raw: z.infer<typeof expenseSchema>) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  try {
    const input = expenseSchema.parse(raw);
    const amount = roundMoney(input.amount);
    const expense = await prisma.expense.create({
      data: {
        category: input.category,
        description: input.description || undefined,
        amount,
        date: new Date(input.date),
        recordedById: auth.user.id,
      },
    });
    await logAudit(auth.user.id, "EXPENSE_ADDED", {
      targetType: "Expense",
      targetId: expense.id,
      metadata: { amount, category: input.category },
    });
    revalidatePath("/finance");
    revalidatePath("/analytics");
    return { ok: true as const };
  } catch (err) {
    console.error("addExpense failed:", err);
    return { ok: false as const, error: dict.finance.addExpenseFailed };
  }
}

export async function deleteExpense(id: string) {
  const auth = await authorize("ADMIN");
  if (!auth.ok) return auth;
  const dict = getDictionary(auth.user.language);

  if (!id || typeof id !== "string") {
    return { ok: false as const, error: dict.finance.deleteExpenseFailed };
  }

  try {
    const existing = await prisma.expense.findUnique({ where: { id }, select: { id: true, amount: true, category: true } });
    if (!existing) return { ok: false as const, error: dict.finance.deleteExpenseFailed };

    await prisma.expense.delete({ where: { id } });
    await logAudit(auth.user.id, "EXPENSE_DELETED", {
      targetType: "Expense",
      targetId: id,
      metadata: { amount: existing.amount, category: existing.category },
    });
    revalidatePath("/finance");
    revalidatePath("/analytics");
    return { ok: true as const };
  } catch (err) {
    console.error("deleteExpense failed:", err);
    return { ok: false as const, error: dict.finance.deleteExpenseFailed };
  }
}

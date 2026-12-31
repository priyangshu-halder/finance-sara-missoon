import { NextRequest, NextResponse } from "next/server";
import Decimal from "decimal.js";
import { z } from "zod";
import { getCurrentUser, requireSuperAdmin } from "@/lib/permissions/auth-guard";
import { handleApiError } from "@/lib/errors/api-response";
import { ValidationError } from "@/lib/errors/app-error";
import { prisma } from "@/lib/db/prisma";
import { createExpense, approveExpense } from "@/modules/expenses/expense-service";

const backdatedExpenseSchema = z.object({
  voucherNumber: z.string().trim().min(2).max(60).optional(),
  categoryId: z.string().uuid().optional(),
  category: z.string().trim().min(2).max(80),
  chartOfAccountId: z.string().uuid().optional(),
  amount: z
    .string()
    .trim()
    .refine((v) => Number.isFinite(Number(v)) && Number(v) > 0, "Expense amount must be positive"),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid expense date (YYYY-MM-DD) is required"),
  payee: z.string().trim().min(2, "Payee / Vendor name must be at least 2 characters").max(120),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "CHEQUE", "UPI"]).optional().default("CASH"),
  description: z.string().trim().max(400).optional(),
  supportingRef: z.string().trim().max(120).optional(),
});

/**
 * Super Admin-only direct backdated expense entry.
 * Creates the expense voucher and atomically approves, pays, and posts it to the
 * General Ledger stamped with businessDate = expenseDate so it immediately reflects
 * in Daybook, Cashbook, Daily Sheet, and Chart of Accounts.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      );
    }

    requireSuperAdmin(user);

    const body = await req.json();
    const parsed = backdatedExpenseSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid backdated expense payload");
    }

    const data = parsed.data;
    const normalizedAmount = new Decimal(data.amount).toFixed(4);

    const created = await createExpense(user, {
      organizationId: user.organizationId,
      voucherNumber: data.voucherNumber,
      categoryId: data.categoryId,
      category: data.category,
      chartOfAccountId: data.chartOfAccountId,
      amount: normalizedAmount,
      expenseDate: data.expenseDate,
      payee: data.payee,
      paymentMethod: data.paymentMethod,
      description: data.description && data.description.length >= 2 ? data.description : undefined,
      supportingRef: data.supportingRef || undefined,
      autoSubmit: true,
    });

    let posted;
    try {
      posted = await approveExpense(user, {
        organizationId: user.organizationId,
        expenseId: created.id,
        reason: `Backdated expense recorded & posted by Super Admin (${data.expenseDate})`,
        autoPayAndPost: true,
        businessDate: data.expenseDate,
        paymentReference: `PAY-${created.voucherNumber}`,
      });
    } catch (postErr) {
      // approveExpense rolled back its own tx; clean up the unpublished voucher record
      await prisma.expense.delete({ where: { id: created.id } }).catch(() => {});
      throw postErr;
    }

    return NextResponse.json(
      {
        success: true,
        expense: posted,
        voucherNumber: created.voucherNumber,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return handleApiError(err, "Failed to record and post backdated expense");
  }
}

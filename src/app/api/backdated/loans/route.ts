import { NextRequest, NextResponse } from "next/server";
import Decimal from "decimal.js";
import { z } from "zod";
import { getCurrentUser, requireSuperAdmin } from "@/lib/permissions/auth-guard";
import { handleApiError } from "@/lib/errors/api-response";
import { NotFoundError, ValidationError } from "@/lib/errors/app-error";
import { prisma } from "@/lib/db/prisma";
import { recordAuditEvent } from "@/modules/audit/audit-service";
import { createLoanApplication } from "@/modules/loans/loan-application-service";
import { createLoanDisbursement } from "@/modules/loans/loan-disbursement-service";
import { createCollectionReceipt } from "@/modules/collections/collection-receipt-service";

const digitizeLoanSchema = z.object({
  customerId: z.string().uuid(),
  schemeId: z.string().uuid(),
  requestedPrincipal: z
    .string()
    .trim()
    .refine((v) => Number.isFinite(Number(v)) && Number(v) > 0, "Principal must be greater than zero"),
  requestedTermMonths: z.coerce.number().int().min(1).max(600),
  totalRepaymentAmount: z
    .string()
    .trim()
    .optional()
    .refine(
      (v) => !v || (Number.isFinite(Number(v)) && Number(v) > 0),
      "Total repayment amount must be greater than zero"
    ),
  disbursementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid loan date (YYYY-MM-DD) is required"),
  collectedAmount: z
    .string()
    .trim()
    .optional()
    .refine(
      (v) => !v || (Number.isFinite(Number(v)) && Number(v) >= 0),
      "Accumulated collected amount must be zero or greater"
    ),
  sourceReference: z.string().trim().min(3).max(100).optional(),
});

/**
 * Super Admin-only direct digitization of ongoing or completed historical loans.
 * Skips maker-checker workflow, document upload, and purpose field while still
 * creating a full LoanAccount, repayment schedule, balanced disbursement GL voucher,
 * and (if accumulated collected amount > 0) allocating historical collections so the
 * remaining balance continues normally or closes automatically when fully repaid.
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
    const parsed = digitizeLoanSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid loan digitization payload");
    }

    const data = parsed.data;
    const principalDec = new Decimal(data.requestedPrincipal);
    const totalRepaymentDec = data.totalRepaymentAmount
      ? new Decimal(data.totalRepaymentAmount)
      : principalDec;
    const collectedDec = data.collectedAmount ? new Decimal(data.collectedAmount) : new Decimal(0);

    if (totalRepaymentDec.lt(principalDec)) {
      throw new ValidationError("Total repayment amount must be greater than or equal to principal");
    }
    if (collectedDec.gt(totalRepaymentDec)) {
      throw new ValidationError(
        `Accumulated collected amount (₹${collectedDec.toFixed(2)}) cannot exceed total repayment amount (₹${totalRepaymentDec.toFixed(2)})`
      );
    }

    const normalizedPrincipal = principalDec.toFixed(4);
    const normalizedTotalRepayment = data.totalRepaymentAmount
      ? totalRepaymentDec.toFixed(4)
      : undefined;

    // Resolve primary CashAccount upfront before mutating anything if recording prior collection
    let primaryCashAccount: { id: string } | null = null;
    if (collectedDec.gt(0)) {
      primaryCashAccount =
        (await prisma.cashAccount.findFirst({
          where: { organizationId: user.organizationId, isActive: true, accountType: "CASH" },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        })) ||
        (await prisma.cashAccount.findFirst({
          where: { organizationId: user.organizationId, isActive: true },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        }));

      if (!primaryCashAccount) {
        throw new NotFoundError("CashAccount", "primary cash account");
      }
    }

    const application = await createLoanApplication(user, {
      organizationId: user.organizationId,
      customerId: data.customerId,
      schemeId: data.schemeId,
      requestedPrincipal: normalizedPrincipal,
      requestedTermMonths: data.requestedTermMonths,
      totalRepaymentAmount: normalizedTotalRepayment,
      purpose: `Ongoing loan record digitized (${data.disbursementDate})`,
      status: "APPROVED",
    });

    await prisma.loanApplication.update({
      where: { id: application.id },
      data: {
        approvedAt: new Date(data.disbursementDate),
        approvedById: user.userId,
      },
    });

    let disbursementResult;
    try {
      disbursementResult = await createLoanDisbursement(user, {
        organizationId: user.organizationId,
        applicationId: application.id,
        disbursementDate: data.disbursementDate,
        amount: normalizedPrincipal,
        sourceReference: data.sourceReference,
      });
    } catch (disbErr) {
      // Avoid leaving an orphaned approved application if disbursement/GL posting fails
      await prisma.loanApplication.delete({ where: { id: application.id } }).catch(() => {});
      throw disbErr;
    }

    let collectionReceipt = null;
    let finalLoanStatus = disbursementResult.loanAccount.status;
    let remainingBalance = new Decimal(
      disbursementResult.loanAccount.principalOutstanding || totalRepaymentDec.toFixed(4)
    );

    if (collectedDec.gt(0) && primaryCashAccount) {
      const receiptNumber = `HIST-COL-${disbursementResult.loanAccount.loanAccountNumber}-${Date.now().toString().slice(-4)}`;
      collectionReceipt = await createCollectionReceipt(user, {
        organizationId: user.organizationId,
        loanAccountId: disbursementResult.loanAccount.id,
        cashAccountId: primaryCashAccount.id,
        receiptNumber,
        businessDate: data.disbursementDate,
        amount: collectedDec.toFixed(4),
        paymentMethod: "CASH",
        reference: `Accumulated prior collection (${data.disbursementDate})`,
      });

      const refreshedLoan = await prisma.loanAccount.findUnique({
        where: { id: disbursementResult.loanAccount.id },
        select: { status: true, principalOutstanding: true },
      });
      if (refreshedLoan) {
        finalLoanStatus = refreshedLoan.status;
        remainingBalance = new Decimal(refreshedLoan.principalOutstanding);
      }
    }

    await recordAuditEvent({
      organizationId: user.organizationId,
      actorId: user.userId,
      action: "backdated.loan.digitized",
      entityType: "LoanAccount",
      entityId: disbursementResult.loanAccount.id,
      metadata: {
        applicationId: application.id,
        loanAccountNumber: disbursementResult.loanAccount.loanAccountNumber,
        customerId: data.customerId,
        schemeId: data.schemeId,
        principal: normalizedPrincipal,
        totalRepayment: totalRepaymentDec.toFixed(4),
        collectedAmount: collectedDec.toFixed(4),
        remainingBalance: remainingBalance.toFixed(4),
        finalLoanStatus,
        disbursementDate: data.disbursementDate,
      },
    });

    return NextResponse.json(
      {
        success: true,
        applicationId: application.id,
        collectedAmount: collectedDec.toFixed(2),
        remainingBalance: remainingBalance.toFixed(2),
        finalStatus: finalLoanStatus,
        collectionReceipt,
        result: {
          ...disbursementResult,
          loanAccount: {
            ...disbursementResult.loanAccount,
            status: finalLoanStatus,
            principalOutstanding: remainingBalance.toFixed(4),
          },
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return handleApiError(err, "Failed to digitize ongoing loan");
  }
}

import { describe, it, expect, vi, beforeEach } from "vitest";
import { ForbiddenError } from "@/lib/errors/app-error";
import type { AuthenticatedUser } from "@/lib/permissions/types";

const mockPrisma = vi.hoisted(() => ({
  expense: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  cashAccount: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  chartOfAccount: {
    findUnique: vi.fn(),
  },
  approvalHistory: {
    create: vi.fn().mockResolvedValue({ id: "hist-1" }),
  },
  $transaction: vi.fn(),
}));

const mockAudit = vi.hoisted(() => ({
  recordAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

const mockPosting = vi.hoisted(() => ({
  postJournalEntry: vi.fn().mockResolvedValue({ id: "je-exp-1" }),
  reverseJournalEntry: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/modules/audit/audit-service", () => mockAudit);
vi.mock("@/modules/accounting/posting-service", () => mockPosting);

import { approveExpense } from "./expense-service";

const ORG_ID = "00000000-0000-0000-0000-000000000010";
const EXP_ID = "00000000-0000-0000-0000-000000000020";

const checkerUser: AuthenticatedUser = {
  userId: "checker-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "checker",
  email: "checker@example.com",
  fullName: "Checker User",
  status: "ACTIVE",
  roles: ["CHECKER"],
  permissions: new Set(["expense.view", "expense.approve", "expense.payment.record"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

const submittedExpense = {
  id: EXP_ID,
  organizationId: ORG_ID,
  branchId: null,
  voucherNumber: "EXP-20261231-0001",
  category: "Office Rent",
  chartOfAccountId: "coa-5001",
  expenseCategory: null,
  amount: "1500.0000",
  expenseDate: "2026-12-30",
  payee: "Landlord Ltd",
  status: "SUBMITTED",
  submittedById: "maker-1",
};

describe("approveExpense with autoPayAndPost", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => unknown) => cb(mockPrisma)
    );
  });

  it("atomically approves, posts balanced GL journal, and marks expense POSTED", async () => {
    mockPrisma.expense.findUnique.mockResolvedValueOnce(submittedExpense);
    mockPrisma.cashAccount.findFirst.mockResolvedValueOnce({
      id: "cash-1",
      organizationId: ORG_ID,
      branchId: null,
      accountType: "CASH",
      chartOfAccountId: "coa-1001",
    });
    mockPrisma.expense.update
      .mockResolvedValueOnce({ ...submittedExpense, status: "APPROVED" })
      .mockResolvedValueOnce({
        ...submittedExpense,
        status: "POSTED",
        cashAccountId: "cash-1",
        paymentReference: "PAY-EXP-20261231-0001",
        journalEntryId: "je-exp-1",
      });

    const result = await approveExpense(checkerUser, {
      organizationId: ORG_ID,
      expenseId: EXP_ID,
      reason: "Verified bill and approved",
      autoPayAndPost: true,
      businessDate: "2026-12-31",
    });

    expect(result.status).toBe("POSTED");
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPosting.postJournalEntry).toHaveBeenCalledWith(
      checkerUser,
      expect.objectContaining({
        businessDate: "2026-12-31",
        sourceModule: "EXPENSES",
        sourceType: "EXPENSE_PAYMENT",
        sourceId: EXP_ID,
        idempotencyKey: "EXP-PAY-PAY-EXP-20261231-0001",
        lines: expect.arrayContaining([
          expect.objectContaining({ accountId: "coa-5001", credit: 0 }),
          expect.objectContaining({ accountId: "coa-1001", cashAccountId: "cash-1", debit: 0 }),
        ]),
      }),
      mockPrisma
    );
    expect(mockPrisma.approvalHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "APPROVE",
          statusBefore: "SUBMITTED",
          statusAfter: "POSTED",
        }),
      })
    );
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "expense.approved" }),
      mockPrisma
    );
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "expense.payment.posted" }),
      mockPrisma
    );
  });

  it("rejects autoPayAndPost when user lacks expense.payment.record and expense.post", async () => {
    const approveOnlyUser: AuthenticatedUser = {
      ...checkerUser,
      permissions: new Set(["expense.view", "expense.approve"]),
    };
    mockPrisma.expense.findUnique.mockResolvedValueOnce(submittedExpense);

    await expect(
      approveExpense(approveOnlyUser, {
        organizationId: ORG_ID,
        expenseId: EXP_ID,
        autoPayAndPost: true,
      })
    ).rejects.toThrow(ForbiddenError);

    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
  });

  it("enforces maker-checker separation on autoPayAndPost", async () => {
    const makerWithApprove: AuthenticatedUser = {
      ...checkerUser,
      userId: "maker-1",
    };
    mockPrisma.expense.findUnique.mockResolvedValueOnce(submittedExpense);

    await expect(
      approveExpense(makerWithApprove, {
        organizationId: ORG_ID,
        expenseId: EXP_ID,
        autoPayAndPost: true,
      })
    ).rejects.toThrow(ForbiddenError);

    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
  });

  it("preserves APPROVED-only behavior when autoPayAndPost is omitted", async () => {
    mockPrisma.expense.findUnique.mockResolvedValueOnce(submittedExpense);
    mockPrisma.expense.update.mockResolvedValueOnce({ ...submittedExpense, status: "APPROVED" });

    const result = await approveExpense(checkerUser, {
      organizationId: ORG_ID,
      expenseId: EXP_ID,
      reason: "Approved only",
    });

    expect(result.status).toBe("APPROVED");
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
  });
});

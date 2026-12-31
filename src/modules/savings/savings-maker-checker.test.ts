import { describe, it, expect, vi, beforeEach } from "vitest";
import { ForbiddenError } from "@/lib/errors/app-error";
import type { AuthenticatedUser } from "@/lib/permissions/types";

const mockPrisma = vi.hoisted(() => ({
  customer: { findUnique: vi.fn() },
  savingsAccount: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  savingsTransaction: {
    findFirst: vi.fn().mockResolvedValue(null),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  cashAccount: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  chartOfAccount: {
    findUnique: vi.fn(),
  },
  approvalHistory: {
    create: vi.fn().mockResolvedValue({ id: "ah-1" }),
    findFirst: vi.fn(),
  },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
}));

const mockAudit = vi.hoisted(() => ({
  recordAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

const mockPosting = vi.hoisted(() => ({
  postJournalEntry: vi.fn().mockResolvedValue({ id: "je-mc-1" }),
  reverseJournalEntry: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/modules/audit/audit-service", () => mockAudit);
vi.mock("@/modules/accounting/posting-service", () => mockPosting);

import {
  openSavingsAccount,
  approveSavingsAccount,
  depositToSavingsAccount,
  withdrawFromSavingsAccount,
  approveSavingsTransaction,
  rejectSavingsTransaction,
} from "./savings-service";

const ORG_ID = "00000000-0000-0000-0000-000000000010";
const CUST_ID = "00000000-0000-0000-0000-000000000020";
const ACC_ID = "00000000-0000-0000-0000-000000000030";
const TX_ID = "00000000-0000-0000-0000-000000000040";

const makerUser: AuthenticatedUser = {
  userId: "maker-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "maker",
  email: "maker@example.com",
  fullName: "Maker Staff",
  status: "ACTIVE",
  roles: ["MAKER"],
  permissions: new Set([
    "savings.account.view",
    "savings.account.create",
    "savings.deposit.create",
    "savings.withdrawal.create",
  ]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

const checkerUser: AuthenticatedUser = {
  userId: "checker-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "checker",
  email: "checker@example.com",
  fullName: "Checker Staff",
  status: "ACTIVE",
  roles: ["CHECKER"],
  permissions: new Set([
    "savings.account.view",
    "savings.transaction.verify",
    "savings.withdrawal.approve",
  ]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

describe("Savings Maker-Checker Control", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => unknown) => cb(mockPrisma)
    );
  });

  it("queues a new savings account and optional initial deposit as PENDING_APPROVAL without posting GL", async () => {
    mockPrisma.customer.findUnique.mockResolvedValueOnce({ id: CUST_ID, organizationId: ORG_ID });
    mockPrisma.savingsAccount.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    mockPrisma.savingsAccount.create.mockResolvedValueOnce({
      id: ACC_ID,
      accountNumber: "SV-200001",
      balance: "0.0000",
      status: "PENDING_APPROVAL",
      customer: { id: CUST_ID, fullName: "Member One" },
      documents: [],
    });

    const acc = await openSavingsAccount(makerUser, {
      organizationId: ORG_ID,
      customerId: CUST_ID,
      accountNumber: "SV-200001",
      productName: "General Savings",
      interestRate: "4.0000",
      initialDepositAmount: "500",
      requireApproval: true,
    });

    expect(acc.status).toBe("PENDING_APPROVAL");
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
    expect(mockPrisma.savingsTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "DEPOSIT",
          amount: "500.0000",
          status: "PENDING_APPROVAL",
          balanceAfter: "0.0000",
        }),
      })
    );
    expect(mockPrisma.approvalHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entityType: "SAVINGS_ACCOUNT",
          entityId: ACC_ID,
          action: "SUBMIT",
          makerId: "maker-1",
        }),
      })
    );
  });

  it("activates pending account and posts initial deposit to GL when checker approves", async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: ACC_ID, organizationId: ORG_ID, status: "PENDING_APPROVAL" },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce({ makerId: "maker-1" });
    mockPrisma.savingsAccount.findUnique.mockResolvedValueOnce({
      id: ACC_ID,
      organizationId: ORG_ID,
      customerId: CUST_ID,
      accountNumber: "SV-200001",
      balance: "0.0000",
      status: "PENDING_APPROVAL",
      customer: { id: CUST_ID, fullName: "Member One" },
      documents: [],
    });
    mockPrisma.savingsTransaction.findFirst.mockResolvedValueOnce({
      id: TX_ID,
      type: "DEPOSIT",
      amount: "500.0000",
      transactionRef: "INIT-SV-200001",
      businessDate: "2026-12-31",
      cashAccountId: null,
    });
    mockPrisma.cashAccount.findFirst.mockResolvedValueOnce({
      id: "cash-1",
      organizationId: ORG_ID,
      chartOfAccountId: "coa-1001",
    });
    mockPrisma.chartOfAccount.findUnique.mockResolvedValueOnce({ id: "coa-2001", code: "2001" });
    mockPrisma.savingsAccount.update.mockResolvedValueOnce({
      id: ACC_ID,
      accountNumber: "SV-200001",
      balance: "500.0000",
      status: "ACTIVE",
    });

    const acc = await approveSavingsAccount(checkerUser, {
      organizationId: ORG_ID,
      accountId: ACC_ID,
    });

    expect(acc.status).toBe("ACTIVE");
    expect(acc.balance).toBe("500.0000");
    expect(mockPosting.postJournalEntry).toHaveBeenCalledTimes(1);
    expect(mockPrisma.savingsTransaction.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: TX_ID },
        data: expect.objectContaining({
          status: "POSTED",
          balanceAfter: "500.0000",
          journalEntryId: "je-mc-1",
        }),
      })
    );
  });

  it("blocks maker from approving their own savings account", async () => {
    const selfApprover: AuthenticatedUser = {
      ...makerUser,
      permissions: new Set([
        "savings.account.view",
        "savings.account.create",
        "savings.transaction.verify",
      ]),
    };
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: ACC_ID, organizationId: ORG_ID, status: "PENDING_APPROVAL" },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce({ makerId: "maker-1" });

    await expect(
      approveSavingsAccount(selfApprover, { organizationId: ORG_ID, accountId: ACC_ID })
    ).rejects.toThrow(ForbiddenError);
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
  });

  it("queues deposit and withdrawal as PENDING_APPROVAL without updating balance or GL", async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: ACC_ID, organizationId: ORG_ID, balance: "1000.0000", minBalance: "0.0000", status: "ACTIVE" },
    ]);
    mockPrisma.savingsTransaction.findFirst.mockResolvedValueOnce(null);
    mockPrisma.savingsAccount.findUnique.mockResolvedValueOnce({
      id: ACC_ID,
      organizationId: ORG_ID,
      accountNumber: "SV-200001",
      customer: { fullName: "Member One" },
    });
    mockPrisma.savingsTransaction.create.mockResolvedValueOnce({
      id: TX_ID,
      type: "DEPOSIT",
      amount: "250.0000",
      status: "PENDING_APPROVAL",
    });

    const dep = await depositToSavingsAccount(makerUser, {
      organizationId: ORG_ID,
      accountId: ACC_ID,
      amount: "250",
      transactionRef: "DEP-100001",
      requireApproval: true,
    });
    expect(dep.status).toBe("PENDING_APPROVAL");
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
    expect(mockPrisma.savingsAccount.update).not.toHaveBeenCalled();

    // Withdrawal request allowed for maker with savings.withdrawal.create when requireApproval=true
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: ACC_ID, organizationId: ORG_ID, balance: "1000.0000", minBalance: "0.0000", status: "ACTIVE" },
    ]);
    mockPrisma.savingsTransaction.findFirst.mockResolvedValueOnce(null);
    mockPrisma.savingsTransaction.create.mockResolvedValueOnce({
      id: "tx-wd-1",
      type: "WITHDRAWAL",
      amount: "300.0000",
      status: "PENDING_APPROVAL",
    });

    const wd = await withdrawFromSavingsAccount(makerUser, {
      organizationId: ORG_ID,
      accountId: ACC_ID,
      amount: "300",
      transactionRef: "WD-100001",
      requireApproval: true,
    });
    expect(wd.status).toBe("PENDING_APPROVAL");
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
    expect(mockPrisma.savingsAccount.update).not.toHaveBeenCalled();
  });

  it("posts balanced GL and updates balance when checker approves pending withdrawal", async () => {
    mockPrisma.$queryRaw
      .mockResolvedValueOnce([
        {
          id: TX_ID,
          organizationId: ORG_ID,
          accountId: ACC_ID,
          type: "WITHDRAWAL",
          amount: "300.0000",
          status: "PENDING_APPROVAL",
          transactionRef: "WD-100001",
          businessDate: "2026-12-31",
          cashAccountId: null,
        },
      ])
      .mockResolvedValueOnce([
        { id: ACC_ID, organizationId: ORG_ID, balance: "1000.0000", minBalance: "0.0000", status: "ACTIVE" },
      ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce({ makerId: "maker-1" });
    mockPrisma.savingsAccount.findUnique.mockResolvedValueOnce({
      id: ACC_ID,
      organizationId: ORG_ID,
      accountNumber: "SV-200001",
      customer: { fullName: "Member One" },
    });
    mockPrisma.cashAccount.findFirst.mockResolvedValueOnce({
      id: "cash-1",
      organizationId: ORG_ID,
      chartOfAccountId: "coa-1001",
    });
    mockPrisma.chartOfAccount.findUnique.mockResolvedValueOnce({ id: "coa-2001", code: "2001" });
    mockPrisma.savingsTransaction.update.mockResolvedValueOnce({
      id: TX_ID,
      type: "WITHDRAWAL",
      status: "POSTED",
      balanceAfter: "700.0000",
      journalEntryId: "je-mc-1",
    });

    const tx = await approveSavingsTransaction(checkerUser, {
      organizationId: ORG_ID,
      transactionId: TX_ID,
    });

    expect(tx.status).toBe("POSTED");
    expect(tx.balanceAfter).toBe("700.0000");
    expect(mockPosting.postJournalEntry).toHaveBeenCalledWith(
      checkerUser,
      expect.objectContaining({
        sourceModule: "SAVINGS",
        sourceType: "SAVINGS_WITHDRAWAL",
        lines: expect.arrayContaining([
          expect.objectContaining({ accountId: "coa-2001", credit: 0 }),
          expect.objectContaining({ accountId: "coa-1001", cashAccountId: "cash-1", debit: 0 }),
        ]),
      }),
      mockPrisma
    );
    expect(mockPrisma.savingsAccount.update).toHaveBeenCalledWith({
      where: { id: ACC_ID },
      data: { balance: "700.0000" },
    });
  });

  it("rejects pending savings transaction without touching balance or GL", async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: TX_ID, organizationId: ORG_ID, type: "DEPOSIT", status: "PENDING_APPROVAL" },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce({ makerId: "maker-1" });
    mockPrisma.savingsTransaction.update.mockResolvedValueOnce({
      id: TX_ID,
      type: "DEPOSIT",
      status: "REJECTED",
    });

    const tx = await rejectSavingsTransaction(checkerUser, {
      organizationId: ORG_ID,
      transactionId: TX_ID,
      reason: "Receipt mismatch",
    });

    expect(tx.status).toBe("REJECTED");
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
    expect(mockPrisma.savingsAccount.update).not.toHaveBeenCalled();
  });
});

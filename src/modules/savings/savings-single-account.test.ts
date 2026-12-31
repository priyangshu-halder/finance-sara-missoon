import { describe, it, expect, vi, beforeEach } from "vitest";
import { ConflictError, ValidationError } from "@/lib/errors/app-error";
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
    findUnique: vi.fn(),
    findFirst: vi.fn().mockResolvedValue(null),
    create: vi.fn(),
  },
  cashAccount: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  chartOfAccount: {
    findUnique: vi.fn(),
  },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
}));

const mockAudit = vi.hoisted(() => ({
  recordAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

const mockPosting = vi.hoisted(() => ({
  postJournalEntry: vi.fn().mockResolvedValue({ id: "je-1" }),
  reverseJournalEntry: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/modules/audit/audit-service", () => mockAudit);
vi.mock("@/modules/accounting/posting-service", () => mockPosting);

import { openSavingsAccount, depositToSavingsAccount } from "./savings-service";

const ORG_ID = "00000000-0000-0000-0000-000000000010";
const CUST_ID = "00000000-0000-0000-0000-000000000020";

const staffUser: AuthenticatedUser = {
  userId: "user-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "maker1",
  email: "maker1@example.com",
  fullName: "Maker One",
  status: "ACTIVE",
  roles: ["MAKER"],
  permissions: new Set(["savings.account.create", "savings.account.view", "savings.deposit.create"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

describe("One Savings Account Per Customer Rule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => unknown) => cb(mockPrisma)
    );
  });

  it("rejects opening a second savings account for the same customer with ConflictError", async () => {
    mockPrisma.customer.findUnique.mockResolvedValueOnce({
      id: CUST_ID,
      organizationId: ORG_ID,
    });
    mockPrisma.savingsAccount.findFirst.mockResolvedValueOnce({
      id: "acc-existing",
      accountNumber: "SV-100001",
    });

    await expect(
      openSavingsAccount(staffUser, {
        organizationId: ORG_ID,
        customerId: CUST_ID,
        accountNumber: "SV-100002",
        productName: "General Savings",
        minBalance: "100.0000",
        interestRate: "4.0000",
        status: "ACTIVE",
      })
    ).rejects.toThrow(ConflictError);

    expect(mockPrisma.savingsAccount.create).not.toHaveBeenCalled();
  });

  it("rejects duplicate account number when customer has no existing account", async () => {
    mockPrisma.customer.findUnique.mockResolvedValueOnce({
      id: CUST_ID,
      organizationId: ORG_ID,
    });
    mockPrisma.savingsAccount.findFirst
      .mockResolvedValueOnce(null) // no existing account for customer
      .mockResolvedValueOnce({ id: "acc-other" }); // duplicate accountNumber

    await expect(
      openSavingsAccount(staffUser, {
        organizationId: ORG_ID,
        customerId: CUST_ID,
        accountNumber: "SV-100001",
        productName: "General Savings",
        minBalance: "100.0000",
        interestRate: "4.0000",
        status: "ACTIVE",
      })
    ).rejects.toThrow(ValidationError);

    expect(mockPrisma.savingsAccount.create).not.toHaveBeenCalled();
  });

  it("opens the first savings account inside a Serializable transaction", async () => {
    mockPrisma.customer.findUnique.mockResolvedValueOnce({
      id: CUST_ID,
      organizationId: ORG_ID,
    });
    mockPrisma.savingsAccount.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    mockPrisma.savingsAccount.create.mockResolvedValueOnce({
      id: "acc-new",
      accountNumber: "SV-100001",
      customerId: CUST_ID,
    });

    const acc = await openSavingsAccount(staffUser, {
      organizationId: ORG_ID,
      customerId: CUST_ID,
      accountNumber: "SV-100001",
      productName: "General Savings",
      minBalance: "100.0000",
      interestRate: "4.0000",
      status: "ACTIVE",
    });

    expect(acc.accountNumber).toBe("SV-100001");
    expect(mockPrisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: "Serializable" }
    );
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "savings.account.opened", entityId: "acc-new" })
    );
  });

  it("posts initial deposit atomically to GL and savings transactions when provided", async () => {
    const cashId = "00000000-0000-0000-0000-000000000030";
    mockPrisma.customer.findUnique.mockResolvedValueOnce({
      id: CUST_ID,
      organizationId: ORG_ID,
    });
    mockPrisma.savingsAccount.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    mockPrisma.savingsAccount.create.mockResolvedValueOnce({
      id: "acc-init",
      accountNumber: "SV-100099",
      customerId: CUST_ID,
      customer: { fullName: "Test Member" },
      balance: "500.0000",
    });
    mockPrisma.cashAccount.findUnique.mockResolvedValueOnce({
      id: cashId,
      organizationId: ORG_ID,
      chartOfAccountId: "coa-cash",
    });
    mockPrisma.chartOfAccount.findUnique.mockResolvedValueOnce({ id: "coa-2001", code: "2001" });

    await openSavingsAccount(staffUser, {
      organizationId: ORG_ID,
      customerId: CUST_ID,
      accountNumber: "SV-100099",
      productName: "General Savings",
      minBalance: "0.0000",
      interestRate: "4.0000",
      status: "ACTIVE",
      initialDepositAmount: "500",
      initialDepositCashAccountId: cashId,
    });

    expect(mockPosting.postJournalEntry).toHaveBeenCalledWith(
      staffUser,
      expect.objectContaining({
        sourceModule: "SAVINGS",
        sourceType: "SAVINGS_DEPOSIT",
        lines: expect.arrayContaining([
          expect.objectContaining({ accountId: "coa-cash", cashAccountId: cashId }),
          expect.objectContaining({ accountId: "coa-2001" }),
        ]),
      }),
      mockPrisma
    );
    expect(mockPrisma.savingsTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountId: "acc-init",
          type: "DEPOSIT",
          amount: "500.0000",
          balanceAfter: "500.0000",
          cashAccountId: cashId,
          journalEntryId: "je-1",
        }),
      })
    );
  });

  it("accepts empty note on savings deposit without throwing min(2) validation error", async () => {
    const accId = "00000000-0000-0000-0000-000000000040";
    mockPrisma.savingsTransaction.findUnique.mockResolvedValueOnce(null);
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      {
        id: accId,
        organizationId: ORG_ID,
        balance: "500.0000",
        minBalance: "0.0000",
        status: "ACTIVE",
      },
    ]);
    mockPrisma.savingsAccount.findUnique.mockResolvedValueOnce({
      id: accId,
      organizationId: ORG_ID,
      accountNumber: "SV-100099",
      balance: "500.0000",
      status: "ACTIVE",
      customer: { fullName: "Test Member" },
    });
    mockPrisma.cashAccount.findFirst.mockResolvedValueOnce({
      id: "cash-1",
      organizationId: ORG_ID,
      chartOfAccountId: "coa-cash",
    });
    mockPrisma.chartOfAccount.findUnique.mockResolvedValueOnce({ id: "coa-2001", code: "2001" });
    mockPrisma.savingsTransaction.create.mockResolvedValueOnce({
      id: "tx-1",
      amount: "250.0000",
      balanceAfter: "750.0000",
    });

    const tx = await depositToSavingsAccount(staffUser, {
      organizationId: ORG_ID,
      accountId: accId,
      amount: "250",
      transactionRef: "DEP-123456",
      note: "",
    });

    expect(tx.amount).toBe("250.0000");
    expect(mockPosting.postJournalEntry).toHaveBeenCalledTimes(1);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import Decimal from "decimal.js";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors/app-error";
import type { AuthenticatedUser } from "@/lib/permissions/types";

const mockPrisma = vi.hoisted(() => ({
  businessSetting: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  },
  cashAccount: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  chartOfAccount: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  loanAccount: {
    findMany: vi.fn(),
  },
  approvalHistory: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
}));

const mockAudit = vi.hoisted(() => ({
  recordAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

const mockPosting = vi.hoisted(() => ({
  postJournalEntry: vi.fn().mockResolvedValue({ id: "je-oi-1" }),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/modules/audit/audit-service", () => mockAudit);
vi.mock("@/modules/accounting/posting-service", () => mockPosting);

import {
  approveOtherIncomeRequest,
  calculateServiceChargeAmount,
  getOtherIncomeEntries,
  OTHER_INCOME_ENTITY_TYPE,
  OTHER_INCOME_SOURCE_MODULE,
  rejectOtherIncomeRequest,
  searchLoansForServiceCharge,
  submitOtherIncomeRequest,
  updateServiceChargePercent,
} from "./other-income-service";
import { classifyEntriesForAccount } from "@/modules/accounting/ledger-service";

const ORG_ID = "00000000-0000-0000-0000-000000000010";
const OTHER_ORG_ID = "00000000-0000-0000-0000-000000000099";
const CASH_ID = "00000000-0000-0000-0000-000000000050";
const REQ_ID = "00000000-0000-0000-0000-000000000060";
const ENTRY_ID = "00000000-0000-0000-0000-000000000070";

const superAdminUser: AuthenticatedUser = {
  userId: "admin-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "superadmin",
  email: "admin@example.com",
  fullName: "Super Admin",
  status: "ACTIVE",
  roles: ["SUPER_ADMIN"],
  permissions: new Set(["*"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: true,
  isOrgAdmin: true,
};

const makerUser: AuthenticatedUser = {
  userId: "maker-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "maker",
  email: "maker@example.com",
  fullName: "Maker Staff",
  status: "ACTIVE",
  roles: ["MAKER"],
  permissions: new Set(["expense.view", "expense.create"]),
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
  permissions: new Set(["expense.view", "expense.approve"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

const dualRoleNonAdmin: AuthenticatedUser = {
  ...makerUser,
  permissions: new Set(["expense.view", "expense.create", "expense.approve"]),
};

function makeSubmitRow(overrides: Record<string, unknown> = {}, snapshotOverrides: Record<string, unknown> = {}) {
  return {
    id: REQ_ID,
    organizationId: ORG_ID,
    entityType: OTHER_INCOME_ENTITY_TYPE,
    entityId: ENTRY_ID,
    action: "SUBMIT",
    statusBefore: null,
    statusAfter: "PENDING_APPROVAL",
    makerId: "maker-1",
    checkerId: null,
    comments: JSON.stringify({
      kind: "OTHER_INCOME_REQUEST",
      entryId: ENTRY_ID,
      incomeType: "INVESTING",
      amount: "25000.0000",
      businessDate: "2027-01-02",
      paymentMethod: "CASH",
      cashAccountId: CASH_ID,
      cashAccountLabel: "Cash in Vault (CASH-001)",
      coaCode: "4005",
      coaName: "Investing Income",
      sourceName: "Mr. Investor",
      description: "Investor capital received",
      referenceNo: "INV-01",
      calculationMode: null,
      baseAmount: null,
      appliedPercent: null,
      loanReferenceNumber: null,
      ...snapshotOverrides,
    }),
    createdAt: new Date("2027-01-02T10:00:00.000Z"),
    maker: { id: "maker-1", fullName: "Maker Staff", username: "maker" },
    checker: null,
    ...overrides,
  };
}

describe("Other Income Module", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => unknown) => cb(mockPrisma)
    );
  });

  it("calculates service charge using exact decimal arithmetic rounded to 2 decimal places", () => {
    expect(calculateServiceChargeAmount("50000", "2")).toBe("1000.00");
    expect(calculateServiceChargeAmount("12345.67", "1.5")).toBe("185.19");
    expect(calculateServiceChargeAmount("10000", "0.333")).toBe("33.30");
  });

  it("restricts updating predefined service charge percentage to Superadmin", async () => {
    await expect(
      updateServiceChargePercent(makerUser, { organizationId: ORG_ID, percent: "2.5" })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateServiceChargePercent(checkerUser, { organizationId: ORG_ID, percent: "2.5" })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateServiceChargePercent(superAdminUser, { organizationId: ORG_ID, percent: "150" })
    ).rejects.toThrow(ValidationError);

    mockPrisma.businessSetting.upsert.mockResolvedValueOnce({ value: "2.50" });
    const updated = await updateServiceChargePercent(superAdminUser, {
      organizationId: ORG_ID,
      percent: "2.5",
    });

    expect(updated.percent).toBe("2.50");
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "other_income.service_charge_percent.updated" })
    );
  });

  it("performs read-only loan amount lookup without exposing sensitive fields", async () => {
    mockPrisma.loanAccount.findMany.mockResolvedValueOnce([
      {
        id: "loan-1",
        loanAccountNumber: "LN-0001",
        principalDisbursed: "50000.0000",
        status: "ACTIVE",
        customer: { fullName: "Asha Devi", customerCode: "CUST-001" },
      },
    ]);

    const results = await searchLoansForServiceCharge(makerUser, "LN-0001");
    expect(results).toEqual([
      {
        id: "loan-1",
        loanAccountNumber: "LN-0001",
        customerName: "Asha Devi",
        customerCode: "CUST-001",
        principalDisbursed: "50000.0000",
        status: "ACTIVE",
      },
    ]);
  });

  it("submits maker entry as PENDING_APPROVAL without posting GL and auto-resolves the single vault", async () => {
    mockPrisma.cashAccount.findFirst.mockResolvedValueOnce({
      id: CASH_ID,
      organizationId: ORG_ID,
      chartOfAccountId: "coa-1001",
      code: "CASH-001",
      name: "Cash in Vault",
      isActive: true,
    });
    mockPrisma.approvalHistory.create.mockResolvedValueOnce(makeSubmitRow());

    const created = await submitOtherIncomeRequest(makerUser, {
      organizationId: ORG_ID,
      incomeType: "INVESTING",
      amount: "25000",
      businessDate: "2027-01-02",
      paymentMethod: "CASH",
      sourceName: "Mr. Investor",
      description: "Investor capital received",
    });

    expect(created.status).toBe("PENDING_APPROVAL");
    expect(created.coaCode).toBe("4005");
    expect(created.cashAccountId).toBe(CASH_ID);
    expect(mockPrisma.cashAccount.findFirst).toHaveBeenCalled();
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "other_income.requested" })
    );
  });

  it("validates required fields for Investing and Miscellaneous", async () => {
    await expect(
      submitOtherIncomeRequest(makerUser, {
        organizationId: ORG_ID,
        incomeType: "INVESTING",
        amount: "1000",
        cashAccountId: CASH_ID,
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      submitOtherIncomeRequest(makerUser, {
        organizationId: ORG_ID,
        incomeType: "MISCELLANEOUS",
        amount: "500",
        cashAccountId: CASH_ID,
      })
    ).rejects.toThrow(ValidationError);
  });

  it("rejects missing permissions, cross-org access, and self-approval by non-admin maker", async () => {
    await expect(
      submitOtherIncomeRequest(checkerUser, {
        organizationId: ORG_ID,
        incomeType: "MISCELLANEOUS",
        amount: "100",
        cashAccountId: CASH_ID,
        description: "Misc",
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      approveOtherIncomeRequest(makerUser, {
        organizationId: ORG_ID,
        requestId: REQ_ID,
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      approveOtherIncomeRequest(checkerUser, {
        organizationId: OTHER_ORG_ID,
        requestId: REQ_ID,
      })
    ).rejects.toThrow(ForbiddenError);

    mockPrisma.$queryRaw.mockResolvedValueOnce([
      {
        id: REQ_ID,
        organizationId: OTHER_ORG_ID,
        entityType: OTHER_INCOME_ENTITY_TYPE,
        entityId: ENTRY_ID,
        action: "SUBMIT",
      },
    ]);
    await expect(
      approveOtherIncomeRequest(checkerUser, {
        organizationId: ORG_ID,
        requestId: REQ_ID,
      })
    ).rejects.toThrow(NotFoundError);

    // Self-approval block
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      {
        id: REQ_ID,
        organizationId: ORG_ID,
        entityType: OTHER_INCOME_ENTITY_TYPE,
        entityId: ENTRY_ID,
        action: "SUBMIT",
      },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce(null);
    mockPrisma.approvalHistory.findUnique.mockResolvedValueOnce(makeSubmitRow());

    await expect(
      approveOtherIncomeRequest(dualRoleNonAdmin, {
        organizationId: ORG_ID,
        requestId: REQ_ID,
      })
    ).rejects.toThrow(ForbiddenError);
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
  });

  it("posts balanced journal entry on checker approval for all 3 income types", async () => {
    for (const [incomeType, coaCode, sourceType] of [
      ["INVESTING", "4005", "INVESTING_INCOME"],
      ["SERVICE_CHARGE", "4006", "SERVICE_CHARGE_INCOME"],
      ["MISCELLANEOUS", "4007", "MISCELLANEOUS_INCOME"],
    ] as const) {
      vi.clearAllMocks();
      mockPrisma.$transaction.mockImplementation(
        async (cb: (tx: typeof mockPrisma) => unknown) => cb(mockPrisma)
      );
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: REQ_ID,
          organizationId: ORG_ID,
          entityType: OTHER_INCOME_ENTITY_TYPE,
          entityId: ENTRY_ID,
          action: "SUBMIT",
        },
      ]);
      mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce(null);
      mockPrisma.approvalHistory.findUnique.mockResolvedValueOnce(
        makeSubmitRow({}, { incomeType, coaCode, amount: "1000.0000" })
      );
      mockPrisma.cashAccount.findUnique.mockResolvedValueOnce({
        id: CASH_ID,
        organizationId: ORG_ID,
        chartOfAccountId: "coa-1001",
        isActive: true,
        name: "Cash in Vault",
      });
      mockPrisma.chartOfAccount.findUnique
        .mockResolvedValueOnce({ id: "coa-4005", code: "4005", name: "Investing Income" })
        .mockResolvedValueOnce({ id: "coa-4006", code: "4006", name: "Service Charge Income" })
        .mockResolvedValueOnce({ id: "coa-4007", code: "4007", name: "Miscellaneous Income" });
      mockPosting.postJournalEntry.mockResolvedValueOnce({ id: `je-${coaCode}` });

      const result = await approveOtherIncomeRequest(checkerUser, {
        organizationId: ORG_ID,
        requestId: REQ_ID,
        reason: "Verified cash receipt",
      });

      expect(result.status).toBe("APPROVED");
      expect(mockPosting.postJournalEntry).toHaveBeenCalledWith(
        checkerUser,
        expect.objectContaining({
          sourceModule: OTHER_INCOME_SOURCE_MODULE,
          sourceType,
          sourceId: ENTRY_ID,
          idempotencyKey: `OI-${ENTRY_ID}`,
          lines: [
            expect.objectContaining({ accountId: "coa-1001", cashAccountId: CASH_ID, debit: new Decimal("1000") }),
            expect.objectContaining({ accountId: `coa-${coaCode}`, credit: new Decimal("1000") }),
          ],
        }),
        mockPrisma
      );
    }
  });

  it("rejects approving an already decided request and allows checker rejection without GL posting", async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      {
        id: REQ_ID,
        organizationId: ORG_ID,
        entityType: OTHER_INCOME_ENTITY_TYPE,
        entityId: ENTRY_ID,
        action: "SUBMIT",
      },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce({ id: "dec-1", action: "APPROVE" });

    await expect(
      approveOtherIncomeRequest(checkerUser, { organizationId: ORG_ID, requestId: REQ_ID })
    ).rejects.toThrow(ValidationError);

    // Reject path
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      {
        id: REQ_ID,
        organizationId: ORG_ID,
        entityType: OTHER_INCOME_ENTITY_TYPE,
        entityId: ENTRY_ID,
        action: "SUBMIT",
      },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce(null);
    mockPrisma.approvalHistory.findUnique.mockResolvedValueOnce(makeSubmitRow());
    mockPrisma.approvalHistory.create.mockResolvedValueOnce({ id: "rej-1" });

    const rejected = await rejectOtherIncomeRequest(checkerUser, {
      organizationId: ORG_ID,
      requestId: REQ_ID,
      reason: "Receipt slip missing",
    });

    expect(rejected.status).toBe("REJECTED");
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "other_income.rejected" }),
      mockPrisma
    );
  });

  it("lists entries with pending items first and filters cleanly", async () => {
    const approvedSubmit = makeSubmitRow(
      { id: "req-1", createdAt: new Date("2027-01-01T10:00:00.000Z") },
      { incomeType: "SERVICE_CHARGE", coaCode: "4006", description: "Loan SC" }
    );
    const pendingSubmit = makeSubmitRow(
      { id: "req-2", createdAt: new Date("2027-01-02T10:00:00.000Z") },
      { incomeType: "INVESTING", coaCode: "4005", description: "Angel investor" }
    );
    const approveRow = {
      id: "dec-1",
      organizationId: ORG_ID,
      entityType: OTHER_INCOME_ENTITY_TYPE,
      entityId: ENTRY_ID,
      action: "APPROVE",
      statusBefore: "PENDING_APPROVAL",
      statusAfter: "APPROVED",
      makerId: "maker-1",
      checkerId: "checker-1",
      comments: JSON.stringify({
        kind: "OTHER_INCOME_DECISION",
        requestId: "req-1",
        decision: "APPROVED",
        comments: "OK",
        journalEntryId: "je-1",
      }),
      createdAt: new Date("2027-01-01T12:00:00.000Z"),
      maker: { id: "maker-1", fullName: "Maker Staff", username: "maker" },
      checker: { id: "checker-1", fullName: "Checker Staff", username: "checker" },
    };

    mockPrisma.approvalHistory.findMany.mockResolvedValueOnce([
      pendingSubmit,
      approveRow,
      approvedSubmit,
    ]);

    const items = await getOtherIncomeEntries(checkerUser);
    expect(items).toHaveLength(2);
    expect(items[0].id).toBe("req-2");
    expect(items[0].status).toBe("PENDING_APPROVAL");
    expect(items[1].id).toBe("req-1");
    expect(items[1].status).toBe("APPROVED");
  });

  it("classifies Investing & Service Charge as Other Income and Miscellaneous as Miscellaneous without double-counting", () => {
    const cashCoaId = "coa-1001";
    const entries = [
      {
        id: "je-inv",
        entryNumber: "JE-1",
        businessDate: "2027-01-02",
        sourceModule: "OTHER_INCOME",
        sourceType: "INVESTING_INCOME",
        status: "POSTED",
        description: "Investor cash",
        sourceId: "e-1",
        postedBy: { id: "u-1", username: "checker", fullName: "Checker" },
        lines: [
          { accountId: cashCoaId, debit: new Decimal("10000"), credit: new Decimal("0"), narration: "", account: { code: "1001", accountType: "ASSET" } },
          { accountId: "coa-4005", debit: new Decimal("0"), credit: new Decimal("10000"), narration: "", account: { code: "4005", accountType: "INCOME" } },
        ],
      },
      {
        id: "je-sc",
        entryNumber: "JE-2",
        businessDate: "2027-01-02",
        sourceModule: "OTHER_INCOME",
        sourceType: "SERVICE_CHARGE_INCOME",
        status: "POSTED",
        description: "Service charge",
        sourceId: "e-2",
        postedBy: { id: "u-1", username: "checker", fullName: "Checker" },
        lines: [
          { accountId: cashCoaId, debit: new Decimal("1000"), credit: new Decimal("0"), narration: "", account: { code: "1001", accountType: "ASSET" } },
          { accountId: "coa-4006", debit: new Decimal("0"), credit: new Decimal("1000"), narration: "", account: { code: "4006", accountType: "INCOME" } },
        ],
      },
      {
        id: "je-misc",
        entryNumber: "JE-3",
        businessDate: "2027-01-02",
        sourceModule: "OTHER_INCOME",
        sourceType: "MISCELLANEOUS_INCOME",
        status: "POSTED",
        description: "Misc receipt",
        sourceId: "e-3",
        postedBy: { id: "u-1", username: "checker", fullName: "Checker" },
        lines: [
          { accountId: cashCoaId, debit: new Decimal("500"), credit: new Decimal("0"), narration: "", account: { code: "1001", accountType: "ASSET" } },
          { accountId: "coa-4007", debit: new Decimal("0"), credit: new Decimal("500"), narration: "", account: { code: "4007", accountType: "INCOME" } },
        ],
      },
    ] as unknown as Parameters<typeof classifyEntriesForAccount>[0];

    const res = classifyEntriesForAccount(entries, cashCoaId, new Set([cashCoaId]), false);
    expect(res.otherIncomeReceived.toFixed(2)).toBe("11000.00");
    expect(res.miscReceived.toFixed(2)).toBe("500.00");
    expect(res.repayment.toFixed(2)).toBe("0.00");
    expect(res.totalReceived.toFixed(2)).toBe("11500.00");
  });
});

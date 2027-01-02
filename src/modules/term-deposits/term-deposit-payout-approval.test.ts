import { describe, it, expect, vi, beforeEach } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors/app-error";
import type { AuthenticatedUser } from "@/lib/permissions/types";

const mockPrisma = vi.hoisted(() => ({
  termDepositAccount: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  savingsAccount: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  savingsTransaction: {
    create: vi.fn(),
  },
  cashAccount: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  chartOfAccount: {
    findUnique: vi.fn(),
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
  postJournalEntry: vi.fn().mockResolvedValue({ id: "je-mat-1" }),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/modules/audit/audit-service", () => mockAudit);
vi.mock("@/modules/accounting/posting-service", () => mockPosting);

import {
  approveMaturityPayoutRequest,
  getMaturityPayoutRequests,
  rejectMaturityPayoutRequest,
  requestTermDepositMaturityPayout,
} from "./term-deposit-service";

const ORG_ID = "00000000-0000-0000-0000-000000000010";
const OTHER_ORG_ID = "00000000-0000-0000-0000-000000000099";
const CUST_ID = "00000000-0000-0000-0000-000000000020";
const TD_ID = "00000000-0000-0000-0000-000000000030";
const SV_ID = "00000000-0000-0000-0000-000000000040";
const CASH_ID = "00000000-0000-0000-0000-000000000050";
const REQ_ID = "00000000-0000-0000-0000-000000000060";

const makerUser: AuthenticatedUser = {
  userId: "maker-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "maker",
  email: "maker@example.com",
  fullName: "Maker Staff",
  status: "ACTIVE",
  roles: ["MAKER"],
  permissions: new Set(["deposit.product.manage", "savings.account.view"]),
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
  permissions: new Set(["savings.account.view", "savings.withdrawal.approve"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

const dualRoleNonAdmin: AuthenticatedUser = {
  ...makerUser,
  permissions: new Set([
    "deposit.product.manage",
    "savings.account.view",
    "savings.withdrawal.approve",
  ]),
};

const activeFdAccount = {
  id: TD_ID,
  organizationId: ORG_ID,
  accountNumber: "FD-100001",
  principal: "50000.0000",
  currentBalance: "50000.0000",
  maturityDate: "2027-01-01",
  projectedMaturityValue: "55000.0000",
  status: "ACTIVE",
  product: { productType: "FD" },
  customer: { id: CUST_ID, fullName: "Asha Devi", customerCode: "CUST-001" },
};

function makeSubmitRow(overrides: Record<string, unknown> = {}) {
  return {
    id: REQ_ID,
    organizationId: ORG_ID,
    entityType: "TERM_DEPOSIT_MATURITY_PAYOUT",
    entityId: TD_ID,
    action: "SUBMIT",
    statusBefore: "ACTIVE",
    statusAfter: "PENDING_APPROVAL",
    makerId: "maker-1",
    checkerId: null,
    comments: JSON.stringify({
      kind: "MATURITY_PAYOUT_REQUEST",
      accountId: TD_ID,
      accountNumber: "FD-100001",
      productType: "FD",
      customerId: CUST_ID,
      customerName: "Asha Devi",
      customerCode: "CUST-001",
      principal: "50000.0000",
      currentBalance: "50000.0000",
      maturityDate: "2027-01-01",
      projectedMaturityValue: "55000.0000",
      payoutAmount: "55000.0000",
      payoutDate: "2027-01-02",
      destination: "SAVINGS",
      cashAccountId: null,
      cashAccountLabel: null,
      savingsAccountId: SV_ID,
      savingsAccountNumber: "SV-100001",
      note: null,
    }),
    createdAt: new Date("2027-01-02T10:00:00.000Z"),
    maker: { id: "maker-1", fullName: "Maker Staff", username: "maker" },
    checker: null,
    ...overrides,
  };
}

describe("Term Deposit Maturity Payout Maker-Checker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => unknown) => cb(mockPrisma)
    );
  });

  it("submits a maturity payout request as PENDING_APPROVAL without disbursing or posting GL", async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: TD_ID, organizationId: ORG_ID, status: "ACTIVE" },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce(null);
    mockPrisma.termDepositAccount.findUnique.mockResolvedValueOnce(activeFdAccount);
    mockPrisma.savingsAccount.findUnique.mockResolvedValueOnce({
      id: SV_ID,
      organizationId: ORG_ID,
      accountNumber: "SV-100001",
      balance: "1000.0000",
    });
    mockPrisma.approvalHistory.create.mockResolvedValueOnce(makeSubmitRow());

    const result = await requestTermDepositMaturityPayout(makerUser, {
      organizationId: ORG_ID,
      accountId: TD_ID,
      payoutAmount: "55000.0000",
      payoutDate: "2027-01-02",
      savingsAccountId: SV_ID,
    });

    expect(result.status).toBe("PENDING_APPROVAL");
    expect(result.payoutAmount).toBe("55000.0000");
    expect(result.destination).toBe("SAVINGS");
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
    expect(mockPrisma.termDepositAccount.update).not.toHaveBeenCalled();
    expect(mockPrisma.savingsAccount.update).not.toHaveBeenCalled();
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "term.deposit.maturity_payout.requested",
        entityId: TD_ID,
      }),
      mockPrisma
    );
  });

  it("rejects duplicate pending maturity payout request on the same account", async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: TD_ID, organizationId: ORG_ID, status: "ACTIVE" },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce(makeSubmitRow());

    await expect(
      requestTermDepositMaturityPayout(makerUser, {
        organizationId: ORG_ID,
        accountId: TD_ID,
        payoutAmount: "55000.0000",
        payoutDate: "2027-01-02",
        cashAccountId: CASH_ID,
      })
    ).rejects.toThrow(ValidationError);

    expect(mockPrisma.approvalHistory.create).not.toHaveBeenCalled();
  });

  it("rejects missing permissions and cross-organization access", async () => {
    await expect(
      requestTermDepositMaturityPayout(checkerUser, {
        organizationId: ORG_ID,
        accountId: TD_ID,
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      approveMaturityPayoutRequest(makerUser, {
        organizationId: ORG_ID,
        requestId: REQ_ID,
      })
    ).rejects.toThrow(ForbiddenError);

    await expect(
      approveMaturityPayoutRequest(checkerUser, {
        organizationId: OTHER_ORG_ID,
        requestId: REQ_ID,
      })
    ).rejects.toThrow(ForbiddenError);

    mockPrisma.approvalHistory.findUnique.mockResolvedValueOnce(
      makeSubmitRow({ organizationId: OTHER_ORG_ID })
    );
    await expect(
      approveMaturityPayoutRequest(checkerUser, {
        organizationId: ORG_ID,
        requestId: REQ_ID,
      })
    ).rejects.toThrow(NotFoundError);
  });

  it("prevents a non-admin maker from approving their own maturity payout request", async () => {
    mockPrisma.approvalHistory.findUnique.mockResolvedValueOnce(makeSubmitRow());
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: TD_ID, organizationId: ORG_ID, status: "ACTIVE" },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce(makeSubmitRow());

    await expect(
      approveMaturityPayoutRequest(dualRoleNonAdmin, {
        organizationId: ORG_ID,
        requestId: REQ_ID,
      })
    ).rejects.toThrow(ForbiddenError);

    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
    expect(mockPrisma.termDepositAccount.update).not.toHaveBeenCalled();
  });

  it("executes the exact maturity payout and balanced GL posting when checker approves", async () => {
    const submitRow = makeSubmitRow();
    mockPrisma.approvalHistory.findUnique.mockResolvedValueOnce(submitRow);
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: TD_ID, organizationId: ORG_ID, status: "ACTIVE" },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce(submitRow);
    mockPrisma.termDepositAccount.findUnique.mockResolvedValueOnce(activeFdAccount);
    mockPrisma.chartOfAccount.findUnique
      .mockResolvedValueOnce({ id: "coa-2003", code: "2003" })
      .mockResolvedValueOnce({ id: "coa-2001", code: "2001" });
    mockPrisma.savingsAccount.findUnique.mockResolvedValueOnce({
      id: SV_ID,
      organizationId: ORG_ID,
      accountNumber: "SV-100001",
      balance: "1000.0000",
    });
    mockPrisma.termDepositAccount.update.mockResolvedValueOnce({
      ...activeFdAccount,
      status: "MATURED",
      closureDate: "2027-01-02",
      closureAmount: "55000.0000",
      closureJournalEntryId: "je-mat-1",
    });

    const settled = await approveMaturityPayoutRequest(checkerUser, {
      organizationId: ORG_ID,
      requestId: REQ_ID,
      reason: "Verified certificate and signature",
    });

    expect(settled.status).toBe("MATURED");
    expect(settled.closureAmount).toBe("55000.0000");
    expect(mockPosting.postJournalEntry).toHaveBeenCalledWith(
      checkerUser,
      expect.objectContaining({
        idempotencyKey: `TD-MAT-${TD_ID}`,
        sourceType: "MATURITY_PAYOUT",
        sourceId: TD_ID,
      }),
      mockPrisma
    );
    expect(mockPrisma.savingsAccount.update).toHaveBeenCalledWith({
      where: { id: SV_ID },
      data: { balance: "56000.0000" },
    });
    expect(mockPrisma.approvalHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "APPROVE",
          statusAfter: "APPROVED",
          makerId: "maker-1",
          checkerId: "checker-1",
        }),
      })
    );
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "term.deposit.maturity_payout.approved" }),
      mockPrisma
    );
  });

  it("rejects approving a request that is no longer the latest pending submission", async () => {
    const submitRow = makeSubmitRow();
    mockPrisma.approvalHistory.findUnique.mockResolvedValueOnce(submitRow);
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: TD_ID, organizationId: ORG_ID, status: "MATURED" },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce({
      id: "ah-approve-1",
      action: "APPROVE",
    });

    await expect(
      approveMaturityPayoutRequest(checkerUser, {
        organizationId: ORG_ID,
        requestId: REQ_ID,
      })
    ).rejects.toThrow(ValidationError);

    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
  });

  it("rejects a pending request without mutating balances or posting GL", async () => {
    const submitRow = makeSubmitRow();
    mockPrisma.approvalHistory.findUnique.mockResolvedValueOnce(submitRow);
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { id: TD_ID, organizationId: ORG_ID, status: "ACTIVE" },
    ]);
    mockPrisma.approvalHistory.findFirst.mockResolvedValueOnce(submitRow);
    mockPrisma.approvalHistory.create.mockResolvedValueOnce({ id: "ah-reject-1" });

    const rejected = await rejectMaturityPayoutRequest(checkerUser, {
      organizationId: ORG_ID,
      requestId: REQ_ID,
      reason: "Signature mismatch on voucher",
    });

    expect(rejected.status).toBe("REJECTED");
    expect(mockPosting.postJournalEntry).not.toHaveBeenCalled();
    expect(mockPrisma.termDepositAccount.update).not.toHaveBeenCalled();
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "term.deposit.maturity_payout.rejected" }),
      mockPrisma
    );
  });

  it("lists payout requests with pending items first and supports status filtering", async () => {
    const approvedSubmit = makeSubmitRow({
      id: "req-approved",
      createdAt: new Date("2027-01-01T10:00:00.000Z"),
    });
    const pendingSubmit = makeSubmitRow({
      id: "req-pending",
      createdAt: new Date("2027-01-02T10:00:00.000Z"),
    });
    const approveDecision = {
      id: "dec-1",
      organizationId: ORG_ID,
      entityType: "TERM_DEPOSIT_MATURITY_PAYOUT",
      entityId: TD_ID,
      action: "APPROVE",
      statusBefore: "PENDING_APPROVAL",
      statusAfter: "APPROVED",
      makerId: "maker-1",
      checkerId: "checker-1",
      comments: JSON.stringify({
        kind: "MATURITY_PAYOUT_DECISION",
        requestId: "req-approved",
        decision: "APPROVED",
        comments: "Approved",
        closureJournalEntryId: "je-1",
      }),
      createdAt: new Date("2027-01-01T12:00:00.000Z"),
      maker: { id: "maker-1", fullName: "Maker Staff", username: "maker" },
      checker: { id: "checker-1", fullName: "Checker Staff", username: "checker" },
    };

    mockPrisma.approvalHistory.findMany.mockResolvedValueOnce([
      pendingSubmit,
      approveDecision,
      approvedSubmit,
    ]);

    const allItems = await getMaturityPayoutRequests(checkerUser);
    expect(allItems).toHaveLength(2);
    expect(allItems[0].id).toBe("req-pending");
    expect(allItems[0].status).toBe("PENDING_APPROVAL");
    expect(allItems[1].id).toBe("req-approved");
    expect(allItems[1].status).toBe("APPROVED");
    expect(allItems[1].checkerName).toBe("Checker Staff");

    mockPrisma.approvalHistory.findMany.mockResolvedValueOnce([
      pendingSubmit,
      approveDecision,
      approvedSubmit,
    ]);
    const pendingOnly = await getMaturityPayoutRequests(checkerUser, {
      status: "PENDING_APPROVAL",
    });
    expect(pendingOnly).toHaveLength(1);
    expect(pendingOnly[0].id).toBe("req-pending");
  });
});

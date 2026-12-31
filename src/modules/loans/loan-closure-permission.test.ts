import { describe, it, expect, vi, beforeEach } from "vitest";
import { ForbiddenError } from "@/lib/errors/app-error";
import type { AuthenticatedUser } from "@/lib/permissions/types";
import { SYSTEM_PERMISSIONS, REUSABLE_PERMISSION_PROFILES } from "@/lib/permissions/permission-registry";

const mockPrisma = vi.hoisted(() => ({
  loanAccount: { findUnique: vi.fn() },
  loanClosure: { findUnique: vi.fn(), findFirst: vi.fn() },
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));

import {
  generateSettlementQuote,
  postLoanClosure,
  reopenLoanClosure,
} from "./loan-closure-service";

const ORG_ID = "00000000-0000-0000-0000-000000000010";
const LOAN_ID = "00000000-0000-0000-0000-000000000001";
const CASH_ID = "00000000-0000-0000-0000-000000000002";

const baseUser: AuthenticatedUser = {
  userId: "user-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "staff1",
  email: "staff1@example.com",
  fullName: "Staff One",
  status: "ACTIVE",
  roles: ["STAFF"],
  permissions: new Set(["loan.account.read"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

const closeAuthorizedUser: AuthenticatedUser = {
  ...baseUser,
  userId: "closer-1",
  permissions: new Set(["loan.account.close"]),
};

const superAdminUser: AuthenticatedUser = {
  ...baseUser,
  userId: "admin-1",
  roles: ["SUPER_ADMIN"],
  permissions: new Set(),
  isSuperAdmin: true,
  isOrgAdmin: true,
};

describe("Loan Closure Permission & No-Reopen Enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks staff without loan.account.close from closing a loan", async () => {
    await expect(
      postLoanClosure(baseUser, {
        organizationId: ORG_ID,
        loanAccountId: LOAN_ID,
        asOfDate: "2026-12-31",
        cashAccountId: CASH_ID,
        reason: "Full settlement",
        idempotencyKey: "key-1",
      })
    ).rejects.toThrow(ForbiddenError);
  });

  it("allows staff with explicit loan.account.close past permission check on close and quote", async () => {
    mockPrisma.loanAccount.findUnique.mockResolvedValueOnce(null);
    await expect(
      generateSettlementQuote(closeAuthorizedUser, {
        organizationId: ORG_ID,
        loanAccountId: LOAN_ID,
        asOfDate: "2026-12-31",
      })
    ).rejects.toThrow(/not found/i);

    mockPrisma.loanClosure.findUnique.mockResolvedValueOnce(null);
    mockPrisma.loanAccount.findUnique.mockResolvedValueOnce(null);
    await expect(
      postLoanClosure(closeAuthorizedUser, {
        organizationId: ORG_ID,
        loanAccountId: LOAN_ID,
        asOfDate: "2026-12-31",
        cashAccountId: CASH_ID,
        reason: "Full settlement",
        idempotencyKey: "key-2",
      })
    ).rejects.toThrow(/not found/i);
  });

  it("blocks reopening closed loans even for SUPER_ADMIN", async () => {
    await expect(
      reopenLoanClosure(superAdminUser, {
        organizationId: ORG_ID,
        closureId: LOAN_ID,
        reason: "Attempt to reopen",
      })
    ).rejects.toThrow(/cannot be reopened/i);
  });

  it("keeps loan.account.close opt-in only (administrative, excluded from default profiles)", () => {
    const closePerm = SYSTEM_PERMISSIONS.find((p) => p.code === "loan.account.close");
    expect(closePerm?.isAdministrative).toBe(true);

    for (const profile of REUSABLE_PERMISSION_PROFILES) {
      expect(profile.permissions).not.toContain("loan.account.close");
    }
  });
});

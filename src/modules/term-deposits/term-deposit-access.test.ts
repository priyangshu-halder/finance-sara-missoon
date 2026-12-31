import { describe, it, expect, vi, beforeEach } from "vitest";
import { ForbiddenError } from "@/lib/errors/app-error";
import type { AuthenticatedUser } from "@/lib/permissions/types";

const mockPrisma = vi.hoisted(() => ({
  depositProduct: {
    count: vi.fn().mockResolvedValue(1),
    findMany: vi.fn().mockResolvedValue([{ id: "prod-1", productType: "FD" }]),
  },
  termDepositAccount: {
    findMany: vi.fn().mockResolvedValue([{ id: "td-1", accountNumber: "FD-001" }]),
    count: vi.fn().mockResolvedValue(1),
    findUnique: vi.fn().mockResolvedValue({
      id: "td-1",
      organizationId: "00000000-0000-0000-0000-000000000010",
      accountNumber: "FD-001",
    }),
  },
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));

import {
  getDepositProducts,
  getTermDepositAccounts,
  getTermDepositAccountById,
} from "./term-deposit-service";

const ORG_ID = "00000000-0000-0000-0000-000000000010";

const checkerUser: AuthenticatedUser = {
  userId: "checker-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "checker",
  email: "checker@example.com",
  fullName: "Checker",
  status: "ACTIVE",
  roles: ["CHECKER"],
  permissions: new Set(["savings.account.view", "deposit.interest.post"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

const unauthorizedUser: AuthenticatedUser = {
  ...checkerUser,
  userId: "other-1",
  permissions: new Set(["unrelated.permission"]),
};

describe("Term Deposit (RD & FD) Read Access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.depositProduct.count.mockResolvedValue(1);
    mockPrisma.depositProduct.findMany.mockResolvedValue([{ id: "prod-1", productType: "FD" }]);
    mockPrisma.termDepositAccount.findMany.mockResolvedValue([{ id: "td-1", accountNumber: "FD-001" }]);
    mockPrisma.termDepositAccount.count.mockResolvedValue(1);
    mockPrisma.termDepositAccount.findUnique.mockResolvedValue({
      id: "td-1",
      organizationId: ORG_ID,
      accountNumber: "FD-001",
    });
  });

  it("allows staff with savings.account.view (without deposit.product.manage) to read RD/FD data", async () => {
    const products = await getDepositProducts(checkerUser);
    expect(products).toHaveLength(1);

    const accounts = await getTermDepositAccounts(checkerUser);
    expect(accounts.total).toBe(1);

    const account = await getTermDepositAccountById(checkerUser, "td-1");
    expect(account.accountNumber).toBe("FD-001");
  });

  it("rejects users lacking any deposit/savings read permission", async () => {
    await expect(getDepositProducts(unauthorizedUser)).rejects.toThrow(ForbiddenError);
    await expect(getTermDepositAccounts(unauthorizedUser)).rejects.toThrow(ForbiddenError);
    await expect(getTermDepositAccountById(unauthorizedUser, "td-1")).rejects.toThrow(ForbiddenError);
  });
});

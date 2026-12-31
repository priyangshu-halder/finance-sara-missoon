import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import * as authGuard from "@/lib/permissions/auth-guard";
import * as expenseService from "@/modules/expenses/expense-service";
import { prisma } from "@/lib/db/prisma";
import { POST } from "./route";

const ORG_ID = "00000000-0000-0000-0000-000000000010";
const EXP_ID = "00000000-0000-0000-0000-000000000020";

const superAdmin = {
  userId: "sa-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "superadmin",
  email: "admin@example.com",
  fullName: "Super Admin",
  status: "ACTIVE" as const,
  roles: ["SUPER_ADMIN"],
  permissions: new Set<string>(),
  scopes: [{ scopeType: "ORGANIZATION" as const, branchId: null, branchCode: null }],
  isSuperAdmin: true,
  isOrgAdmin: true,
};

const makerUser = {
  ...superAdmin,
  userId: "maker-1",
  roles: ["MAKER"],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

describe("POST /api/backdated/expenses", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(null);
    const req = new NextRequest("http://localhost:3000/api/backdated/expenses", {
      method: "POST",
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-Super Admin users", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(makerUser as any);
    const req = new NextRequest("http://localhost:3000/api/backdated/expenses", {
      method: "POST",
      body: JSON.stringify({
        category: "Office Rent",
        amount: "2500",
        expenseDate: "2026-09-10",
        payee: "Landlord",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("creates and atomically posts backdated expense to accounting on expenseDate", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(superAdmin as any);
    const createSpy = vi.spyOn(expenseService, "createExpense").mockResolvedValue({
      id: EXP_ID,
      voucherNumber: "BD-EXP-1001",
      status: "SUBMITTED",
    } as any);
    const approveSpy = vi.spyOn(expenseService, "approveExpense").mockResolvedValue({
      id: EXP_ID,
      voucherNumber: "BD-EXP-1001",
      status: "POSTED",
      journalEntryId: "je-1",
    } as any);

    const req = new NextRequest("http://localhost:3000/api/backdated/expenses", {
      method: "POST",
      body: JSON.stringify({
        voucherNumber: "BD-EXP-1001",
        category: "Office Rent",
        amount: "2500",
        expenseDate: "2026-09-10",
        payee: "City Landlord",
        paymentMethod: "CASH",
        description: "Old register entry",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.expense.status).toBe("POSTED");
    expect(createSpy).toHaveBeenCalledWith(
      superAdmin,
      expect.objectContaining({
        amount: "2500.0000",
        expenseDate: "2026-09-10",
        autoSubmit: true,
      })
    );
    expect(approveSpy).toHaveBeenCalledWith(
      superAdmin,
      expect.objectContaining({
        expenseId: EXP_ID,
        autoPayAndPost: true,
        businessDate: "2026-09-10",
        paymentReference: "PAY-BD-EXP-1001",
      })
    );
  });

  it("cleans up unpublished expense if GL posting fails", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(superAdmin as any);
    vi.spyOn(expenseService, "createExpense").mockResolvedValue({
      id: EXP_ID,
      voucherNumber: "BD-EXP-1002",
    } as any);
    vi.spyOn(expenseService, "approveExpense").mockRejectedValue(
      new Error("Fiscal period is closed")
    );
    const deleteSpy = vi.spyOn(prisma.expense, "delete").mockResolvedValue({ id: EXP_ID } as any);

    const req = new NextRequest("http://localhost:3000/api/backdated/expenses", {
      method: "POST",
      body: JSON.stringify({
        category: "Office Rent",
        amount: "2500",
        expenseDate: "2025-01-05",
        payee: "City Landlord",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(deleteSpy).toHaveBeenCalledWith({ where: { id: EXP_ID } });
  });
});

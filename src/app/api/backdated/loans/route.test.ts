import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import * as authGuard from "@/lib/permissions/auth-guard";
import * as appService from "@/modules/loans/loan-application-service";
import * as disbService from "@/modules/loans/loan-disbursement-service";
import * as receiptService from "@/modules/collections/collection-receipt-service";
import * as auditService from "@/modules/audit/audit-service";
import { prisma } from "@/lib/db/prisma";
import { POST } from "./route";

const ORG_ID = "00000000-0000-0000-0000-000000000010";
const CUST_ID = "00000000-0000-0000-0000-000000000020";
const SCHEME_ID = "00000000-0000-0000-0000-000000000030";
const APP_ID = "00000000-0000-0000-0000-000000000040";
const LOAN_ID = "00000000-0000-0000-0000-000000000050";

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

const checkerUser = {
  ...superAdmin,
  userId: "checker-1",
  roles: ["CHECKER_APPROVER"],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

describe("POST /api/backdated/loans", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(null);
    const req = new NextRequest("http://localhost:3000/api/backdated/loans", {
      method: "POST",
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-Super Admin users", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(checkerUser as any);
    const req = new NextRequest("http://localhost:3000/api/backdated/loans", {
      method: "POST",
      body: JSON.stringify({
        customerId: CUST_ID,
        schemeId: SCHEME_ID,
        requestedPrincipal: "15000",
        requestedTermMonths: 12,
        disbursementDate: "2026-08-15",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("digitizes an ongoing loan with no collected amount (ACTIVE full balance)", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(superAdmin as any);
    vi.spyOn(appService, "createLoanApplication").mockResolvedValue({ id: APP_ID } as any);
    vi.spyOn(prisma.loanApplication, "update").mockResolvedValue({ id: APP_ID } as any);
    vi.spyOn(disbService, "createLoanDisbursement").mockResolvedValue({
      loanAccount: {
        id: LOAN_ID,
        loanAccountNumber: "LN-HIST-001",
        status: "ACTIVE",
        principalOutstanding: "16800.0000",
      },
    } as any);
    const receiptSpy = vi.spyOn(receiptService, "createCollectionReceipt");
    const auditSpy = vi.spyOn(auditService, "recordAuditEvent").mockResolvedValue(undefined as any);

    const req = new NextRequest("http://localhost:3000/api/backdated/loans", {
      method: "POST",
      body: JSON.stringify({
        customerId: CUST_ID,
        schemeId: SCHEME_ID,
        requestedPrincipal: "15000",
        requestedTermMonths: 12,
        totalRepaymentAmount: "16800",
        disbursementDate: "2026-08-15",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.finalStatus).toBe("ACTIVE");
    expect(body.collectedAmount).toBe("0.00");
    expect(body.remainingBalance).toBe("16800.00");
    expect(receiptSpy).not.toHaveBeenCalled();
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({ action: "backdated.loan.digitized", entityId: LOAN_ID })
    );
  });

  it("allocates accumulated collected amount on an ongoing loan leaving remaining balance ACTIVE", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(superAdmin as any);
    vi.spyOn(prisma.cashAccount, "findFirst").mockResolvedValue({ id: "cash-1" } as any);
    vi.spyOn(appService, "createLoanApplication").mockResolvedValue({ id: APP_ID } as any);
    vi.spyOn(prisma.loanApplication, "update").mockResolvedValue({ id: APP_ID } as any);
    vi.spyOn(disbService, "createLoanDisbursement").mockResolvedValue({
      loanAccount: {
        id: LOAN_ID,
        loanAccountNumber: "LN-HIST-002",
        status: "ACTIVE",
        principalOutstanding: "16800.0000",
      },
    } as any);
    const receiptSpy = vi
      .spyOn(receiptService, "createCollectionReceipt")
      .mockResolvedValue({ id: "rcpt-1" } as any);
    vi.spyOn(prisma.loanAccount, "findUnique").mockResolvedValue({
      status: "ACTIVE",
      principalOutstanding: "10800.0000",
    } as any);
    vi.spyOn(auditService, "recordAuditEvent").mockResolvedValue(undefined as any);

    const req = new NextRequest("http://localhost:3000/api/backdated/loans", {
      method: "POST",
      body: JSON.stringify({
        customerId: CUST_ID,
        schemeId: SCHEME_ID,
        requestedPrincipal: "15000",
        requestedTermMonths: 12,
        totalRepaymentAmount: "16800",
        disbursementDate: "2026-08-15",
        collectedAmount: "6000",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.finalStatus).toBe("ACTIVE");
    expect(body.collectedAmount).toBe("6000.00");
    expect(body.remainingBalance).toBe("10800.00");
    expect(receiptSpy).toHaveBeenCalledWith(
      superAdmin,
      expect.objectContaining({
        loanAccountId: LOAN_ID,
        cashAccountId: "cash-1",
        amount: "6000.0000",
        businessDate: "2026-08-15",
      })
    );
  });

  it("marks loan CLOSED when full total repayment has already been collected", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(superAdmin as any);
    vi.spyOn(prisma.cashAccount, "findFirst").mockResolvedValue({ id: "cash-1" } as any);
    vi.spyOn(appService, "createLoanApplication").mockResolvedValue({ id: APP_ID } as any);
    vi.spyOn(prisma.loanApplication, "update").mockResolvedValue({ id: APP_ID } as any);
    vi.spyOn(disbService, "createLoanDisbursement").mockResolvedValue({
      loanAccount: {
        id: LOAN_ID,
        loanAccountNumber: "LN-HIST-003",
        status: "ACTIVE",
        principalOutstanding: "16800.0000",
      },
    } as any);
    vi.spyOn(receiptService, "createCollectionReceipt").mockResolvedValue({ id: "rcpt-2" } as any);
    vi.spyOn(prisma.loanAccount, "findUnique").mockResolvedValue({
      status: "CLOSED",
      principalOutstanding: "0.0000",
    } as any);
    vi.spyOn(auditService, "recordAuditEvent").mockResolvedValue(undefined as any);

    const req = new NextRequest("http://localhost:3000/api/backdated/loans", {
      method: "POST",
      body: JSON.stringify({
        customerId: CUST_ID,
        schemeId: SCHEME_ID,
        requestedPrincipal: "15000",
        requestedTermMonths: 12,
        totalRepaymentAmount: "16800",
        disbursementDate: "2025-08-15",
        collectedAmount: "16800",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.finalStatus).toBe("CLOSED");
    expect(body.remainingBalance).toBe("0.00");
  });

  it("rejects collectedAmount exceeding total repayment before creating any records", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(superAdmin as any);
    const createAppSpy = vi.spyOn(appService, "createLoanApplication");

    const req = new NextRequest("http://localhost:3000/api/backdated/loans", {
      method: "POST",
      body: JSON.stringify({
        customerId: CUST_ID,
        schemeId: SCHEME_ID,
        requestedPrincipal: "15000",
        requestedTermMonths: 12,
        totalRepaymentAmount: "16800",
        disbursementDate: "2026-08-15",
        collectedAmount: "17000",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("UNPROCESSABLE_ENTITY");
    expect(createAppSpy).not.toHaveBeenCalled();
  });

  it("cleans up orphaned application if disbursement fails", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(superAdmin as any);
    vi.spyOn(appService, "createLoanApplication").mockResolvedValue({ id: APP_ID } as any);
    vi.spyOn(prisma.loanApplication, "update").mockResolvedValue({ id: APP_ID } as any);
    vi.spyOn(disbService, "createLoanDisbursement").mockRejectedValue(
      new Error("Fiscal period is closed")
    );
    const deleteSpy = vi
      .spyOn(prisma.loanApplication, "delete")
      .mockResolvedValue({ id: APP_ID } as any);

    const req = new NextRequest("http://localhost:3000/api/backdated/loans", {
      method: "POST",
      body: JSON.stringify({
        customerId: CUST_ID,
        schemeId: SCHEME_ID,
        requestedPrincipal: "15000",
        requestedTermMonths: 12,
        disbursementDate: "2025-01-01",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(deleteSpy).toHaveBeenCalledWith({ where: { id: APP_ID } });
  });
});

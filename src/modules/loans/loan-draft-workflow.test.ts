import { describe, it, expect, vi, beforeEach } from "vitest";
import { ForbiddenError } from "@/lib/errors/app-error";
import type { AuthenticatedUser } from "@/lib/permissions/types";

const mockPrisma = vi.hoisted(() => ({
  loanApplication: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  loanApplicationDocument: {
    createMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  loanScheme: {
    findUnique: vi.fn(),
  },
  $transaction: vi.fn(),
}));

const mockStorage = vi.hoisted(() => ({
  validateDocumentAttachmentFile: vi.fn(),
  saveLoanApplicationDocument: vi.fn(),
  deleteStoredFile: vi.fn().mockResolvedValue(undefined),
}));

const mockAudit = vi.hoisted(() => ({
  recordAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));
vi.mock("@/lib/storage/storage-provider", () => mockStorage);
vi.mock("@/modules/audit/audit-service", () => mockAudit);

import {
  getLoanApplications,
  getLoanApplicationById,
  updateLoanApplicationDraft,
  deleteLoanApplicationDraft,
} from "./loan-application-service";

const makerUser: AuthenticatedUser = {
  userId: "maker-1",
  organizationId: "org-1",
  organizationCode: "ORG",
  username: "maker1",
  email: "maker1@example.com",
  fullName: "Maker One",
  status: "ACTIVE",
  roles: ["MAKER"],
  permissions: new Set(["loan.application.view", "loan.application.create"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: false,
  isOrgAdmin: false,
};

const checkerUser: AuthenticatedUser = {
  ...makerUser,
  userId: "checker-1",
  username: "checker1",
  email: "checker1@example.com",
  fullName: "Checker One",
  roles: ["CHECKER"],
  permissions: new Set(["loan.application.view", "loan.application.create", "loan.application.approve"]),
};

describe("Loan Application Draft Visibility, Edit & Delete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof mockPrisma) => unknown) => cb(mockPrisma));
  });

  it("applies server-side draft visibility guard in getLoanApplications alongside search", async () => {
    mockPrisma.loanApplication.findMany.mockResolvedValueOnce([]);
    mockPrisma.loanApplication.count.mockResolvedValueOnce(0);

    await getLoanApplications(checkerUser, { search: "Dairy" });

    const callArg = mockPrisma.loanApplication.findMany.mock.calls[0][0];
    expect(callArg.where.organizationId).toBe("org-1");
    expect(callArg.where.AND).toHaveLength(2);
    expect(callArg.where.AND[0]).toEqual({
      OR: [
        { status: { not: "DRAFT" } },
        { createdById: "checker-1" },
        { AND: [{ createdById: null }, { submittedById: "checker-1" }] },
      ],
    });
  });

  it("blocks checker from reading another maker's draft via getLoanApplicationById", async () => {
    mockPrisma.loanApplication.findUnique.mockResolvedValueOnce({
      id: "app-1",
      organizationId: "org-1",
      status: "DRAFT",
      createdById: "maker-1",
      submittedById: "maker-1",
    });

    await expect(getLoanApplicationById(checkerUser, "app-1")).rejects.toThrow(ForbiddenError);
  });

  it("blocks editing a non-DRAFT or another maker's draft application", async () => {
    mockPrisma.loanApplication.findUnique.mockResolvedValueOnce({
      id: "app-1",
      organizationId: "org-1",
      status: "SUBMITTED",
      createdById: "maker-1",
      documents: [],
    });
    await expect(
      updateLoanApplicationDraft(makerUser, "app-1", { purpose: "Updated purpose" })
    ).rejects.toThrow(ForbiddenError);

    mockPrisma.loanApplication.findUnique.mockResolvedValueOnce({
      id: "app-2",
      organizationId: "org-1",
      status: "DRAFT",
      createdById: "maker-1",
      documents: [],
    });
    await expect(
      updateLoanApplicationDraft(checkerUser, "app-2", { purpose: "Hijack attempt" })
    ).rejects.toThrow(ForbiddenError);
  });

  it("updates maker's own DRAFT application and records audit event", async () => {
    mockPrisma.loanApplication.findUnique.mockResolvedValueOnce({
      id: "app-1",
      organizationId: "org-1",
      schemeId: "scheme-1",
      requestedPrincipal: "10000.0000",
      requestedTermMonths: 12,
      totalRepaymentAmount: "11200.0000",
      purpose: "Original purpose",
      status: "DRAFT",
      createdById: "maker-1",
      documents: [],
    });
    mockPrisma.loanApplication.update.mockResolvedValueOnce({ id: "app-1" });
    mockPrisma.loanApplication.findUniqueOrThrow.mockResolvedValueOnce({
      id: "app-1",
      purpose: "Updated dairy equipment",
      documents: [],
    });

    const updated = await updateLoanApplicationDraft(makerUser, "app-1", {
      purpose: "Updated dairy equipment",
    });

    expect(updated.purpose).toBe("Updated dairy equipment");
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "loan.application.updated", entityId: "app-1" }),
      mockPrisma
    );
  });

  it("blocks deleting submitted or other maker's drafts", async () => {
    mockPrisma.loanApplication.findUnique.mockResolvedValueOnce({
      id: "app-1",
      organizationId: "org-1",
      status: "SUBMITTED",
      createdById: "maker-1",
      documents: [],
      disbursements: [],
    });
    await expect(deleteLoanApplicationDraft(makerUser, "app-1")).rejects.toThrow(ForbiddenError);

    mockPrisma.loanApplication.findUnique.mockResolvedValueOnce({
      id: "app-2",
      organizationId: "org-1",
      status: "DRAFT",
      createdById: "maker-1",
      documents: [],
      disbursements: [],
    });
    await expect(deleteLoanApplicationDraft(checkerUser, "app-2")).rejects.toThrow(ForbiddenError);
  });

  it("deletes maker's own DRAFT, removes documents, records audit event, and cleans up files", async () => {
    mockPrisma.loanApplication.findUnique.mockResolvedValueOnce({
      id: "app-1",
      organizationId: "org-1",
      customerId: "cust-1",
      requestedPrincipal: "15000.0000",
      status: "DRAFT",
      createdById: "maker-1",
      documents: [{ id: "doc-1", storagePath: "org-1/loans/app-1/doc_1.pdf" }],
      disbursements: [],
    });

    const result = await deleteLoanApplicationDraft(makerUser, "app-1");

    expect(result).toEqual({ deleted: true, id: "app-1" });
    expect(mockPrisma.loanApplicationDocument.deleteMany).toHaveBeenCalledWith({
      where: { organizationId: "org-1", applicationId: "app-1" },
    });
    expect(mockPrisma.loanApplication.delete).toHaveBeenCalledWith({ where: { id: "app-1" } });
    expect(mockAudit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "loan.application.deleted", entityId: "app-1" }),
      mockPrisma
    );
    expect(mockStorage.deleteStoredFile).toHaveBeenCalledWith("org-1/loans/app-1/doc_1.pdf");
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import * as authGuard from "@/lib/permissions/auth-guard";
import { prisma } from "@/lib/db/prisma";
import * as storageProvider from "@/lib/storage/storage-provider";

describe("Savings Account Document API (/api/savings/accounts/[id]/documents/[docId])", () => {
  const mockUser = {
    userId: "user-uuid-1",
    organizationId: "11111111-1111-1111-1111-111111111111",
    organizationCode: "RAYHAN-MFI",
    username: "admin",
    email: "admin@rayhan.org",
    fullName: "System Admin",
    roles: ["ORG_ADMIN"],
    permissions: new Set(["savings.account.view"]),
    scopeType: "ORGANIZATION" as const,
    branchId: null,
    isSuperAdmin: false,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3000/api/savings/accounts/sav-1/documents/doc-1");
    const res = await GET(req, { params: { id: "sav-1", docId: "doc-1" } });

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 403 when user lacks permission", async () => {
    const userWithoutPerm = {
      ...mockUser,
      permissions: new Set(["unrelated.perm"]),
    };
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(userWithoutPerm as unknown as authGuard.AuthenticatedUser);

    const req = new NextRequest("http://localhost:3000/api/savings/accounts/sav-1/documents/doc-1");
    const res = await GET(req, { params: { id: "sav-1", docId: "doc-1" } });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("FORBIDDEN");
  });

  it("returns 404 when document is not found or belongs to another organization", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(mockUser as unknown as authGuard.AuthenticatedUser);
    vi.spyOn(prisma.savingsAccountDocument, "findFirst").mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3000/api/savings/accounts/sav-1/documents/doc-not-found");
    const res = await GET(req, { params: { id: "sav-1", docId: "doc-not-found" } });

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.message).toBe("Savings account document not found");
  });

  it("streams savings document with secure headers and inline disposition", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(mockUser as unknown as authGuard.AuthenticatedUser);

    vi.spyOn(prisma.savingsAccountDocument, "findFirst").mockResolvedValue({
      id: "doc-1",
      organizationId: mockUser.organizationId,
      accountId: "sav-1",
      fileName: "savings_form.pdf",
      storagePath: "11111111-1111-1111-1111-111111111111/savings/sav-1/doc_1.pdf",
      mimeType: "application/pdf",
      fileSize: 1024,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as Awaited<ReturnType<typeof prisma.savingsAccountDocument.findFirst>>);

    const fileContent = Buffer.from("%PDF-1.4 savings account application");
    vi.spyOn(storageProvider, "readStoredFile").mockResolvedValue(fileContent);

    const req = new NextRequest("http://localhost:3000/api/savings/accounts/sav-1/documents/doc-1");
    const res = await GET(req, { params: { id: "sav-1", docId: "doc-1" } });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Length")).toBe(fileContent.length.toString());
    expect(res.headers.get("Cache-Control")).toBe("private, no-cache, no-store, must-revalidate");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Disposition")).toBe('inline; filename="savings_form.pdf"');

    const arrayBuffer = await res.arrayBuffer();
    expect(Buffer.from(arrayBuffer)).toEqual(fileContent);
  });

  it("streams savings document with attachment disposition when download=true", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(mockUser as unknown as authGuard.AuthenticatedUser);

    vi.spyOn(prisma.savingsAccountDocument, "findFirst").mockResolvedValue({
      id: "doc-1",
      organizationId: mockUser.organizationId,
      accountId: "sav-1",
      fileName: "kyc_doc.png",
      storagePath: "11111111-1111-1111-1111-111111111111/savings/sav-1/doc_1.png",
      mimeType: "image/png",
      fileSize: 2048,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as Awaited<ReturnType<typeof prisma.savingsAccountDocument.findFirst>>);

    const fileContent = Buffer.from("fake-png-data");
    vi.spyOn(storageProvider, "readStoredFile").mockResolvedValue(fileContent);

    const req = new NextRequest("http://localhost:3000/api/savings/accounts/sav-1/documents/doc-1?download=true");
    const res = await GET(req, { params: { id: "sav-1", docId: "doc-1" } });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="kyc_doc.png"');
  });
});

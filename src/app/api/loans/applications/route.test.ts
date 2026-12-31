import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockAuth = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
}));

const mockService = vi.hoisted(() => ({
  createLoanApplication: vi.fn(),
  getLoanApplications: vi.fn(),
}));

vi.mock("@/lib/permissions/auth-guard", () => mockAuth);
vi.mock("@/modules/loans/loan-application-service", () => mockService);

import { POST } from "./route";

describe("POST /api/loans/applications validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.getCurrentUser.mockResolvedValue({
      userId: "user-1",
      organizationId: "org-1",
      roles: ["MAKER"],
      permissions: new Set(["loan.application.create"]),
    });
  });

  it("rejects multipart loan application when no documents are attached", async () => {
    const formData = new FormData();
    formData.append("customerId", "00000000-0000-0000-0000-000000000001");
    formData.append("schemeId", "00000000-0000-0000-0000-000000000002");
    formData.append("purpose", "Working capital loan");

    const req = new NextRequest("http://localhost:3000/api/loans/applications", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.message).toMatch(/document/i);
    expect(mockService.createLoanApplication).not.toHaveBeenCalled();
  });

  it("rejects JSON loan application without document upload", async () => {
    const req = new NextRequest("http://localhost:3000/api/loans/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: "00000000-0000-0000-0000-000000000001",
        schemeId: "00000000-0000-0000-0000-000000000002",
        purpose: "Working capital loan",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.message).toMatch(/document/i);
    expect(mockService.createLoanApplication).not.toHaveBeenCalled();
  });

  it("forwards multipart loan application when at least one document is attached", async () => {
    mockService.createLoanApplication.mockResolvedValueOnce({ id: "app-1", status: "DRAFT" });

    const formData = new FormData();
    formData.append("customerId", "00000000-0000-0000-0000-000000000001");
    formData.append("schemeId", "00000000-0000-0000-0000-000000000002");
    formData.append("purpose", "Working capital loan");
    formData.append(
      "documents",
      new File([Buffer.from("%PDF-1.4 test")], "application.pdf", { type: "application/pdf" })
    );

    const req = new NextRequest("http://localhost:3000/api/loans/applications", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(mockService.createLoanApplication).toHaveBeenCalledTimes(1);
    const calledFiles = mockService.createLoanApplication.mock.calls[0][2];
    expect(calledFiles).toHaveLength(1);
    expect(calledFiles[0].fileName).toBe("application.pdf");
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import * as authGuard from "@/lib/permissions/auth-guard";
import * as customerService from "@/modules/customers/customer-service";

describe("Customers API (/api/customers)", () => {
  const mockUser = {
    userId: "user-uuid-1",
    organizationId: "11111111-1111-1111-1111-111111111111",
    organizationCode: "RAYHAN-MFI",
    username: "admin",
    email: "admin@rayhan.org",
    fullName: "System Admin",
    roles: ["ORG_ADMIN"],
    permissions: new Set(["customer.list.view"]),
    scopeType: "ORGANIZATION" as const,
    branchId: null,
    isSuperAdmin: false,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3000/api/customers");
    const res = await GET(req);

    expect(res.status).toBe(401);
  });

  it("passes groupId and search parameters to getCustomers", async () => {
    vi.spyOn(authGuard, "getCurrentUser").mockResolvedValue(mockUser as any);
    const getCustomersSpy = vi.spyOn(customerService, "getCustomers").mockResolvedValue({
      items: [],
      pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    } as any);

    const req = new NextRequest("http://localhost:3000/api/customers?groupId=group-abc&search=Aadhaar123");
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(getCustomersSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        groupId: "group-abc",
        search: "Aadhaar123",
      })
    );
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { ValidationError } from "@/lib/errors/app-error";
import type { AuthenticatedUser } from "@/lib/permissions/types";

const mockPrisma = vi.hoisted(() => ({
  businessSetting: {
    findMany: vi.fn(),
    upsert: vi.fn(),
    deleteMany: vi.fn(),
  },
  organization: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  auditEvent: {
    create: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: mockPrisma,
  default: mockPrisma,
}));

vi.mock("@/modules/audit/audit-service", () => ({
  recordAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

import { updateCompanySettings, getPublicSettings } from "./settings-service";

const superAdmin: AuthenticatedUser = {
  userId: "user-1",
  organizationId: "org-1",
  organizationCode: "SARA-MISSION",
  username: "admin",
  email: "admin@saramission.org",
  fullName: "Admin",
  status: "ACTIVE",
  roles: ["SUPER_ADMIN"],
  permissions: new Set(["*"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: true,
  isOrgAdmin: true,
};

describe("Company Logo Saving & Removal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof mockPrisma) => unknown) => cb(mockPrisma));
    mockPrisma.businessSetting.findMany.mockResolvedValue([]);
    mockPrisma.organization.findUnique.mockResolvedValue({
      id: "org-1",
      code: "SARA-MISSION",
      name: "Sara Mission",
      currency: "INR",
      timezone: "Asia/Kolkata",
    });
  });

  it("saves large (>100KB) base64 PNG logo without truncating", async () => {
    const largeBase64 = "A".repeat(120_000);
    const largeLogo = `data:image/png;base64,${largeBase64}`;

    mockPrisma.businessSetting.findMany.mockResolvedValue([
      { key: "company.logo", value: largeLogo },
    ]);

    const result = await updateCompanySettings(superAdmin, { companyLogo: largeLogo });

    expect(mockPrisma.businessSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId_key: { organizationId: "org-1", key: "company.logo" } },
        update: { value: largeLogo },
        create: { organizationId: "org-1", key: "company.logo", value: largeLogo },
      })
    );
    expect(result.companyLogo).toBe(largeLogo);

    const publicSettings = await getPublicSettings("SARA-MISSION");
    expect(publicSettings.companyLogo).toBe(largeLogo);
  });

  it("deletes company.logo row when companyLogo is explicitly cleared (null)", async () => {
    await updateCompanySettings(superAdmin, { companyLogo: null });

    expect(mockPrisma.businessSetting.deleteMany).toHaveBeenCalledWith({
      where: { organizationId: "org-1", key: "company.logo" },
    });
    expect(mockPrisma.businessSetting.upsert).not.toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId_key: { organizationId: "org-1", key: "company.logo" } },
      })
    );
  });

  it("rejects SVG data URIs and invalid logo strings", async () => {
    await expect(
      updateCompanySettings(superAdmin, {
        companyLogo: "data:image/svg+xml;base64,PHN2Zy8+",
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      updateCompanySettings(superAdmin, {
        companyLogo: "not-a-valid-logo",
      })
    ).rejects.toThrow(ValidationError);
  });
});

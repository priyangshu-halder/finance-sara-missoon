import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { ConflictError, SetupRequiredError, UnauthorizedError } from "@/lib/errors/app-error";

const mockPrisma = vi.hoisted(() => ({
  organization: {
    count: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
  },
  branch: { create: vi.fn() },
  permission: { createMany: vi.fn(), findMany: vi.fn() },
  role: { create: vi.fn() },
  rolePermission: { createMany: vi.fn() },
  user: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  userRole: { create: vi.fn() },
  userScope: { create: vi.fn() },
  businessSetting: { createMany: vi.fn() },
  chartOfAccount: { createMany: vi.fn(), findMany: vi.fn() },
  cashAccount: { create: vi.fn() },
  fiscalPeriod: { create: vi.fn() },
  auditEvent: { create: vi.fn() },
  session: { create: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: mockPrisma,
  default: mockPrisma,
}));

vi.mock("@/lib/permissions/permission-seeder", () => ({
  seedPermissionsAndProfiles: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/modules/audit/audit-service", () => ({
  recordAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

import { getSetupStatus, completeInitialSetup, setupInputSchema } from "./setup-service";
import { login } from "@/modules/identity/auth-service";

const VALID_SETUP_INPUT = {
  organizationName: "Sara Mission Finance",
  appName: "Sara Mission ERP",
  organizationCode: "SARA-MISSION",
  branchName: "Head Office",
  branchCode: "MAIN-001",
  address: "100 Main Street, Kolkata",
  officialEmail: "info@saramission.org",
  phoneNumber: "+91 90000 00000",
  currency: "INR",
  timezone: "Asia/Kolkata",
  adminFullName: "Priyangshu Halder",
  adminUsername: "admin",
  adminEmail: "admin@saramission.org",
  adminPassword: "StrongPassword@123",
};

describe("First-Run Setup Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports needsSetup=true when no organization exists", async () => {
    mockPrisma.organization.count.mockResolvedValueOnce(0);
    const status = await getSetupStatus();
    expect(status).toEqual({ needsSetup: true, dbReady: true });
  });

  it("reports needsSetup=false when an organization exists", async () => {
    mockPrisma.organization.count.mockResolvedValueOnce(1);
    const status = await getSetupStatus();
    expect(status).toEqual({ needsSetup: false, dbReady: true });
  });

  it("reports dbReady=false with DATABASE_NOT_INITIALIZED on Prisma P2021", async () => {
    mockPrisma.organization.count.mockRejectedValueOnce({ code: "P2021" });
    const status = await getSetupStatus();
    expect(status.needsSetup).toBe(true);
    expect(status.dbReady).toBe(false);
    expect(status.errorCode).toBe("DATABASE_NOT_INITIALIZED");
  });

  it("reports dbReady=false with DATABASE_UNAVAILABLE on Prisma P1001", async () => {
    mockPrisma.organization.count.mockRejectedValueOnce({
      code: "P1001",
      name: "PrismaClientInitializationError",
    });
    const status = await getSetupStatus();
    expect(status.needsSetup).toBe(true);
    expect(status.dbReady).toBe(false);
    expect(status.errorCode).toBe("DATABASE_UNAVAILABLE");
  });

  it("validates setupInputSchema and rejects weak passwords or bad org codes", () => {
    expect(setupInputSchema.safeParse(VALID_SETUP_INPUT).success).toBe(true);
    expect(
      setupInputSchema.safeParse({ ...VALID_SETUP_INPUT, adminPassword: "short" }).success
    ).toBe(false);
    expect(
      setupInputSchema.safeParse({ ...VALID_SETUP_INPUT, organizationCode: "bad code!" }).success
    ).toBe(false);
  });

  it("permanently locks setup when an organization already exists", async () => {
    mockPrisma.$transaction.mockImplementationOnce(async (cb: (tx: typeof mockPrisma) => unknown) => {
      mockPrisma.organization.count.mockResolvedValueOnce(1);
      return await cb(mockPrisma);
    });

    await expect(completeInitialSetup(VALID_SETUP_INPUT)).rejects.toThrow(ConflictError);
    expect(mockPrisma.organization.create).not.toHaveBeenCalled();
  });

  it("creates org, branch, SUPER_ADMIN, CoA, fiscal period, cash accounts, and audit event atomically", async () => {
    mockPrisma.$transaction.mockImplementationOnce(async (cb: (tx: typeof mockPrisma) => unknown) => {
      mockPrisma.organization.count.mockResolvedValueOnce(0);
      mockPrisma.organization.create.mockResolvedValueOnce({
        id: "org-1",
        code: "SARA-MISSION",
        name: "Sara Mission Finance",
        currency: "INR",
        timezone: "Asia/Kolkata",
      });
      mockPrisma.branch.create.mockResolvedValueOnce({
        id: "branch-1",
        code: "MAIN-001",
        name: "Head Office",
      });
      mockPrisma.permission.createMany.mockResolvedValueOnce({ count: 86 });
      mockPrisma.permission.findMany.mockResolvedValueOnce([{ id: "perm-1" }]);
      mockPrisma.role.create
        .mockResolvedValueOnce({ id: "role-super", code: "SUPER_ADMIN" })
        .mockResolvedValueOnce({ id: "role-org", code: "ORG_ADMIN" });
      mockPrisma.rolePermission.createMany.mockResolvedValueOnce({ count: 2 });
      mockPrisma.user.create.mockResolvedValueOnce({
        id: "user-1",
        username: "admin",
        email: "admin@saramission.org",
        fullName: "Priyangshu Halder",
      });
      mockPrisma.chartOfAccount.findMany.mockResolvedValueOnce([
        { id: "coa-cash", code: "1001" },
        { id: "coa-bank", code: "1002" },
      ]);
      return await cb(mockPrisma);
    });

    const res = await completeInitialSetup(VALID_SETUP_INPUT, "127.0.0.1");
    expect(res.organization.code).toBe("SARA-MISSION");
    expect(res.adminUser.username).toBe("admin");
    expect(mockPrisma.businessSetting.createMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.chartOfAccount.createMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.cashAccount.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.fiscalPeriod.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.auditEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "system.setup.completed" }),
      })
    );
  });
});

describe("Login without organizationCode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("throws SetupRequiredError when no organizations exist", async () => {
    mockPrisma.organization.findMany.mockResolvedValueOnce([]);
    mockPrisma.organization.count.mockResolvedValueOnce(0);

    await expect(
      login({ username: "admin", password: "StrongPassword@123" })
    ).rejects.toThrow(SetupRequiredError);
  });

  it("authenticates automatically against the single active organization", async () => {
    const hash = await bcrypt.hash("StrongPassword@123", 4);
    mockPrisma.organization.findMany.mockResolvedValueOnce([
      { id: "org-1", code: "SARA-MISSION", name: "Sara Mission", status: "ACTIVE" },
    ]);
    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: "user-1",
      organizationId: "org-1",
      username: "admin",
      email: "admin@saramission.org",
      fullName: "Admin",
      passwordHash: hash,
      status: "ACTIVE",
      organization: { id: "org-1", code: "SARA-MISSION", name: "Sara Mission", status: "ACTIVE" },
      userRoles: [{ role: { code: "SUPER_ADMIN", rolePermissions: [] } }],
      userScopes: [{ scopeType: "ORGANIZATION", branchId: null, branch: null }],
      userPermissions: [],
      permissionProfile: null,
    });
    mockPrisma.$transaction.mockResolvedValueOnce([{}, {}]);

    const res = await login({ username: "admin", password: "StrongPassword@123" });
    expect(res.user.organizationCode).toBe("SARA-MISSION");
    expect(res.user.isSuperAdmin).toBe(true);
    expect(res.token).toBeTruthy();
  });

  it("rejects ambiguous username across multiple active organizations", async () => {
    mockPrisma.organization.findMany.mockResolvedValueOnce([
      { id: "org-1", code: "ORG1", status: "ACTIVE" },
      { id: "org-2", code: "ORG2", status: "ACTIVE" },
    ]);
    mockPrisma.user.findMany.mockResolvedValueOnce([
      { id: "u1", organization: { id: "org-1", code: "ORG1", status: "ACTIVE" } },
      { id: "u2", organization: { id: "org-2", code: "ORG2", status: "ACTIVE" } },
    ]);

    await expect(
      login({ username: "admin", password: "StrongPassword@123" })
    ).rejects.toThrow(UnauthorizedError);
  });
});

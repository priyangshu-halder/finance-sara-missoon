import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { ConflictError } from "@/lib/errors/app-error";
import { isPrismaConnectionError, isPrismaMissingTableError } from "@/lib/errors/api-response";
import { codeSchema, emailSchema, passwordSchema } from "@/lib/validation/schemas";
import { SYSTEM_PERMISSIONS } from "@/lib/permissions/permission-registry";
import { seedPermissionsAndProfiles } from "@/lib/permissions/permission-seeder";

export interface SetupStatus {
  needsSetup: boolean;
  dbReady: boolean;
  errorCode?: "DATABASE_NOT_INITIALIZED" | "DATABASE_UNAVAILABLE" | "UNKNOWN_ERROR";
  message?: string;
}

export const setupInputSchema = z
  .object({
    organizationName: z.string().trim().min(2, "Organization name must be at least 2 characters").max(100),
    appName: z.string().trim().max(100).optional(),
    organizationCode: codeSchema,
    branchName: z.string().trim().min(2, "Branch name must be at least 2 characters").max(100),
    branchCode: codeSchema,
    address: z.string().trim().min(2, "Location / address is required").max(300),
    officialEmail: z.union([emailSchema, z.literal("")]).optional(),
    phoneNumber: z.string().trim().max(30).optional(),
    currency: z
      .string()
      .trim()
      .length(3, "Currency must be a 3-letter ISO code")
      .transform((val) => val.toUpperCase())
      .default("INR"),
    timezone: z.string().trim().min(2).max(50).default("Asia/Kolkata"),
    adminFullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
    adminUsername: z
      .string()
      .trim()
      .min(3, "Username must be at least 3 characters")
      .max(50)
      .regex(/^[a-zA-Z0-9_.-]+$/, "Username may contain only letters, numbers, dots, hyphens, or underscores"),
    adminEmail: emailSchema,
    adminPassword: passwordSchema,
  });

export type SetupInput = z.infer<typeof setupInputSchema>;

const BASELINE_CHART_OF_ACCOUNTS = [
  // Assets (1000 - 1999)
  { code: "1001", name: "Cash in Vault (Main)", accountType: "ASSET", description: "Main branch physical cash vault" },
  { code: "1002", name: "Primary Bank Account", accountType: "ASSET", description: "Primary operating commercial bank account" },
  { code: "1201", name: "Loan Principal Receivable", accountType: "ASSET", description: "Outstanding loan principal due from borrowers" },
  { code: "1202", name: "Interest Receivable on Loans", accountType: "ASSET", description: "Accrued interest due from borrowers" },
  { code: "1203", name: "Fee & Charges Receivable", accountType: "ASSET", description: "Processing and administrative fees due" },
  { code: "1204", name: "Penalty Receivable", accountType: "ASSET", description: "Late payment penalty due" },

  // Liabilities (2000 - 2999)
  { code: "2001", name: "Member Savings Deposit Liability", accountType: "LIABILITY", description: "Voluntary member savings balances" },
  { code: "2002", name: "Recurring Deposit (RD) Liability", accountType: "LIABILITY", description: "Member recurring deposit holdings" },
  { code: "2003", name: "Fixed Deposit (FD) Liability", accountType: "LIABILITY", description: "Member term fixed deposit contracts" },
  { code: "2004", name: "Advance Collections (Unapplied Credit)", accountType: "LIABILITY", description: "Borrower advance payments awaiting installment allocation" },

  // Equity (3000 - 3999)
  { code: "3001", name: "Paid-in Capital", accountType: "EQUITY", description: "Initial capital contributions" },
  { code: "3002", name: "Retained Earnings", accountType: "EQUITY", description: "Accumulated surplus profits and reserves" },

  // Income (4000 - 4999)
  { code: "4001", name: "Interest Income on Microloans", accountType: "INCOME", description: "Earned interest from active loan portfolio" },
  { code: "4002", name: "Loan Processing Fee Income", accountType: "INCOME", description: "Upfront documentation and loan processing fees" },
  { code: "4003", name: "Penalty and Late Fee Income", accountType: "INCOME", description: "Penalties collected on overdue installments" },
  { code: "4004", name: "Deposit Penalty & Fee Income", accountType: "INCOME", description: "Premature withdrawal penalty and deposit charges" },
  { code: "4005", name: "Investing Income", accountType: "INCOME", description: "Cash received from investors and external capital sources" },
  { code: "4006", name: "Service Charge Income", accountType: "INCOME", description: "Service charges collected on manual amounts or loan references" },
  { code: "4007", name: "Miscellaneous Income", accountType: "INCOME", description: "Miscellaneous cash received for other operational purposes" },

  // Expenses (5000 - 5999)
  { code: "5001", name: "Branch Rent & Office Expense", accountType: "EXPENSE", description: "Monthly premises rent and office supplies" },
  { code: "5002", name: "Bank Charges & Transaction Fees", accountType: "EXPENSE", description: "Commercial bank transaction fees" },
  { code: "5003", name: "Provision for Loan Impairment", accountType: "EXPENSE", description: "Expected credit loss and bad debt provisions" },
  { code: "5004", name: "Interest Expense on Member Deposits", accountType: "EXPENSE", description: "Interest expense accrued/paid on savings, RD, and FD" },
  { code: "5005", name: "Staff Salaries & Allowances", accountType: "EXPENSE", description: "Field and administrative staff compensation" },
  { code: "5006", name: "Travel & Field Conveyance", accountType: "EXPENSE", description: "Loan recovery and collection field travel" },
  { code: "5007", name: "Utilities & Communication", accountType: "EXPENSE", description: "Electricity, internet, telephone, and printing" },
  { code: "5008", name: "General Operating & Administrative", accountType: "EXPENSE", description: "Audit, legal, software, and miscellaneous expenses" },
];

const MONTH_ABBR = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"] as const;

function buildCurrentFiscalPeriod(now = new Date()) {
  const year = now.getUTCFullYear();
  const monthIdx = now.getUTCMonth();
  const startDate = new Date(Date.UTC(year, monthIdx, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, monthIdx + 1, 0, 23, 59, 59, 999));
  return {
    name: `FY${year}-${MONTH_ABBR[monthIdx]}`,
    startDate,
    endDate,
  };
}

/**
 * Checks whether the application requires first-run setup without throwing on empty or unmigrated databases.
 */
export async function getSetupStatus(): Promise<SetupStatus> {
  try {
    const orgCount = await prisma.organization.count();
    return {
      needsSetup: orgCount === 0,
      dbReady: true,
    };
  } catch (err: unknown) {
    if (isPrismaMissingTableError(err)) {
      return {
        needsSetup: true,
        dbReady: false,
        errorCode: "DATABASE_NOT_INITIALIZED",
        message:
          "Database tables are not created yet. Please run database migrations (npx prisma migrate deploy) on your server, then retry.",
      };
    }

    if (isPrismaConnectionError(err)) {
      return {
        needsSetup: true,
        dbReady: false,
        errorCode: "DATABASE_UNAVAILABLE",
        message:
          "Unable to connect to the database. Please verify your DATABASE_URL environment variable and ensure MySQL is running.",
      };
    }

    console.error("Failed to check setup status:", err);
    return {
      needsSetup: true,
      dbReady: false,
      errorCode: "UNKNOWN_ERROR",
      message: "Unable to verify application setup status.",
    };
  }
}

/**
 * Performs one-time atomic initialization of the primary organization, head office branch,
 * baseline chart of accounts, initial fiscal period, cash accounts, and Super Admin account.
 * Permanently locked once any organization exists.
 */
export async function completeInitialSetup(rawInput: SetupInput, ipAddress?: string) {
  const input = setupInputSchema.parse(rawInput);
  const passwordHash = await bcrypt.hash(input.adminPassword, 10);
  const appName = input.appName && input.appName.length > 0 ? input.appName : input.organizationName;
  const officialEmail =
    input.officialEmail && input.officialEmail.length > 0 ? input.officialEmail : input.adminEmail;
  const fiscalPeriod = buildCurrentFiscalPeriod();

  const result = await prisma.$transaction(
    async (tx) => {
      // Concurrency-safe one-time lock: reject if any organization already exists
      const existingOrgCount = await tx.organization.count();
      if (existingOrgCount > 0) {
        throw new ConflictError("Application is already configured. Setup wizard is locked.");
      }

      const org = await tx.organization.create({
        data: {
          code: input.organizationCode,
          name: input.organizationName,
          currency: input.currency,
          timezone: input.timezone,
          status: "ACTIVE",
        },
      });

      const branch = await tx.branch.create({
        data: {
          organizationId: org.id,
          code: input.branchCode,
          name: input.branchName,
        },
      });

      // Seed baseline permission records idempotently in a single bulk insert
      await tx.permission.createMany({
        data: SYSTEM_PERMISSIONS.map((perm) => ({
          code: perm.code,
          module: perm.module,
          description: perm.description,
        })),
        skipDuplicates: true,
      });

      const allPermissions = await tx.permission.findMany({
        select: { id: true },
      });

      const superAdminRole = await tx.role.create({
        data: {
          organizationId: org.id,
          code: "SUPER_ADMIN",
          name: "Super Administrator",
          description: "Full, unrestricted system control and configuration authorization.",
          isSystem: true,
        },
      });

      const orgAdminRole = await tx.role.create({
        data: {
          organizationId: org.id,
          code: "ORG_ADMIN",
          name: "Organization Administrator",
          description: "Full control over organization settings, staff, products, and ledger.",
          isSystem: true,
        },
      });

      if (allPermissions.length > 0) {
        await tx.rolePermission.createMany({
          data: [
            ...allPermissions.map((p) => ({
              roleId: superAdminRole.id,
              permissionId: p.id,
            })),
            ...allPermissions.map((p) => ({
              roleId: orgAdminRole.id,
              permissionId: p.id,
            })),
          ],
          skipDuplicates: true,
        });
      }

      const adminUser = await tx.user.create({
        data: {
          organizationId: org.id,
          username: input.adminUsername,
          email: input.adminEmail,
          fullName: input.adminFullName,
          passwordHash,
          status: "ACTIVE",
        },
      });

      await tx.userRole.create({
        data: {
          userId: adminUser.id,
          roleId: superAdminRole.id,
        },
      });

      await tx.userScope.create({
        data: {
          userId: adminUser.id,
          branchId: null,
          scopeType: "ORGANIZATION",
        },
      });

      // Persist initial organization branding and regional preferences
      const settingsData: Array<{ organizationId: string; key: string; value: string }> = [
        { organizationId: org.id, key: "company.name", value: input.organizationName },
        { organizationId: org.id, key: "company.appName", value: appName },
        { organizationId: org.id, key: "company.address", value: input.address },
        { organizationId: org.id, key: "company.registeredOfficeAddress", value: input.address },
        { organizationId: org.id, key: "company.officialEmail", value: officialEmail },
        { organizationId: org.id, key: "company.currency", value: input.currency },
        { organizationId: org.id, key: "company.timeZone", value: input.timezone },
        { organizationId: org.id, key: "company.dateFormat", value: "DD/MM/YYYY" },
        {
          organizationId: org.id,
          key: "company.financialYearStart",
          value: input.currency === "INR" ? "April 1" : "January 1",
        },
      ];

      if (input.phoneNumber && input.phoneNumber.length > 0) {
        settingsData.push({
          organizationId: org.id,
          key: "company.phoneNumber",
          value: input.phoneNumber,
        });
      }

      await tx.businessSetting.createMany({
        data: settingsData,
      });

      // Seed structural Chart of Accounts (no invented loan/deposit interest rates)
      await tx.chartOfAccount.createMany({
        data: BASELINE_CHART_OF_ACCOUNTS.map((acc) => ({
          organizationId: org.id,
          code: acc.code,
          name: acc.name,
          accountType: acc.accountType,
          currency: input.currency,
          description: acc.description,
          isSystem: true,
        })),
      });

      const createdCoas = await tx.chartOfAccount.findMany({
        where: {
          organizationId: org.id,
          code: { in: ["1001", "1002"] },
        },
        select: { id: true, code: true },
      });

      const cashCoa = createdCoas.find((c) => c.code === "1001");

      if (cashCoa) {
        await tx.cashAccount.create({
          data: {
            organizationId: org.id,
            branchId: branch.id,
            chartOfAccountId: cashCoa.id,
            code: "CASH-MAIN",
            name: "Main Account",
            accountType: "CASH",
          },
        });
      }

      await tx.fiscalPeriod.create({
        data: {
          organizationId: org.id,
          name: fiscalPeriod.name,
          startDate: fiscalPeriod.startDate,
          endDate: fiscalPeriod.endDate,
          isClosed: false,
        },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: org.id,
          actorId: adminUser.id,
          action: "system.setup.completed",
          entityType: "Organization",
          entityId: org.id,
          metadata: JSON.stringify({
            organizationCode: org.code,
            branchCode: branch.code,
            currency: org.currency,
            timezone: org.timezone,
            adminUsername: adminUser.username,
          }),
          ipAddress: ipAddress || null,
        },
      });

      return {
        organization: {
          id: org.id,
          code: org.code,
          name: org.name,
          currency: org.currency,
          timezone: org.timezone,
        },
        branch: {
          id: branch.id,
          code: branch.code,
          name: branch.name,
        },
        adminUser: {
          id: adminUser.id,
          username: adminUser.username,
          email: adminUser.email,
          fullName: adminUser.fullName,
        },
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 30000,
    }
  );

  // Seed remaining maker/checker roles and reusable permission profiles outside the lock
  try {
    await seedPermissionsAndProfiles(result.organization.id);
  } catch (err) {
    console.error("Warning: failed to seed secondary permission profiles after setup:", err);
  }

  return result;
}

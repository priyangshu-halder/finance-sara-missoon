import { describe, it, expect, vi, beforeEach } from "vitest";
import Decimal from "decimal.js";
import type { AuthenticatedUser } from "@/lib/permissions/types";

const mockPrisma = vi.hoisted(() => ({
  journalEntry: {
    count: vi.fn(),
    findMany: vi.fn(),
    aggregate: vi.fn(),
  },
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mockPrisma, default: mockPrisma }));

import { getDaybook } from "./ledger-service";

const ORG_ID = "00000000-0000-0000-0000-000000000010";

const adminUser: AuthenticatedUser = {
  userId: "user-1",
  organizationId: ORG_ID,
  organizationCode: "ORG",
  username: "admin",
  email: "admin@example.com",
  fullName: "Admin",
  status: "ACTIVE",
  roles: ["SUPER_ADMIN"],
  permissions: new Set(["accounting.ledger.read"]),
  scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
  isSuperAdmin: true,
  isOrgAdmin: true,
};

function makeJournalEntry(id: string, entryNumber: string, businessDate: string, createdAtIso: string) {
  return {
    id,
    organizationId: ORG_ID,
    entryNumber,
    businessDate,
    postingDate: new Date(`${businessDate}T00:00:00.000Z`),
    createdAt: new Date(createdAtIso),
    sourceModule: "COLLECTIONS",
    sourceType: "COLLECTION_RECEIPT",
    sourceId: `REF-${id}`,
    description: `Entry ${entryNumber}`,
    totalDebit: new Decimal(1000),
    totalCredit: new Decimal(1000),
    status: "POSTED",
    reversalOfId: null,
    reversalReason: null,
    reversalOf: null,
    reversedBy: null,
    postedBy: { id: "user-1", username: "admin", fullName: "Admin" },
    lines: [
      {
        id: `${id}-l1`,
        lineNumber: 1,
        accountId: "coa-1",
        debit: new Decimal(1000),
        credit: new Decimal(0),
        narration: "Debit",
        account: { code: "1001", name: "Cash", accountType: "ASSET" },
      },
      {
        id: `${id}-l2`,
        lineNumber: 2,
        accountId: "coa-2",
        debit: new Decimal(0),
        credit: new Decimal(1000),
        narration: "Credit",
        account: { code: "1201", name: "Loan", accountType: "ASSET" },
      },
    ],
  };
}

describe("getDaybook recordedDate grouping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("groups entries by IST createdAt recorded date and shows newest dates first", async () => {
    mockPrisma.journalEntry.count.mockResolvedValueOnce(2);
    mockPrisma.journalEntry.findMany.mockResolvedValueOnce([
      // Entered today (2026-12-31 IST) for a PREVIOUS due date (2026-12-20)
      makeJournalEntry("e-today", "JV-2", "2026-12-20", "2026-12-31T10:00:00.000Z"),
      // Entered yesterday (2026-12-30 IST) for a FUTURE RD due date (2027-01-15)
      makeJournalEntry("e-yest", "JV-1", "2027-01-15", "2026-12-30T10:00:00.000Z"),
    ]);
    mockPrisma.journalEntry.aggregate.mockResolvedValueOnce({
      _sum: { totalDebit: new Decimal(2000), totalCredit: new Decimal(2000) },
    });

    const result = await getDaybook(adminUser, {
      organizationId: ORG_ID,
      startDate: "2026-12-30",
      endDate: "2026-12-31",
      sortOrder: "desc",
      groupBy: "recordedDate",
    });

    // Filters createdAt using IST day boundaries
    expect(mockPrisma.journalEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: {
            gte: new Date("2026-12-30T00:00:00.000+05:30"),
            lte: new Date("2026-12-31T23:59:59.999+05:30"),
          },
        }),
        orderBy: [{ createdAt: "desc" }, { entryNumber: "desc" }],
      })
    );

    // Grouped by recorded IST date (newest first), NOT past/future businessDate
    expect(result.dateGroups.map((g) => g.date)).toEqual(["2026-12-31", "2026-12-30"]);
    expect(result.dateGroups[0].vouchers[0].recordedDate).toBe("2026-12-31");
    expect(result.dateGroups[0].vouchers[0].businessDate).toBe("2026-12-20");
    expect(result.dateGroups[1].vouchers[0].recordedDate).toBe("2026-12-30");
    expect(result.dateGroups[1].vouchers[0].businessDate).toBe("2027-01-15");
  });
});

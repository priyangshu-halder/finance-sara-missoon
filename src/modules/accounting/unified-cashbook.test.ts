import { describe, it, expect } from "vitest";
import Decimal from "decimal.js";
import { classifyEntriesForAccount } from "./ledger-service";

const COA_CASH = "coa-1001";
const COA_BANK = "coa-1002";
const COA_SAVINGS = "coa-2001";
const COA_LOAN = "coa-1201";

const ALL_CASH_COA = new Set([COA_CASH, COA_BANK]);

function makeEntry(overrides: {
  id: string;
  entryNumber: string;
  sourceModule: string;
  sourceType: string;
  description: string;
  lines: Array<{
    accountId: string;
    code: string;
    debit: number;
    credit: number;
    narration?: string;
  }>;
}) {
  return {
    id: overrides.id,
    organizationId: "org-1",
    entryNumber: overrides.entryNumber,
    businessDate: "2026-12-31",
    postingDate: new Date("2026-12-31T00:00:00Z"),
    sourceModule: overrides.sourceModule,
    sourceType: overrides.sourceType,
    sourceId: null,
    description: overrides.description,
    status: "POSTED",
    idempotencyKey: null,
    postedById: "user-1",
    createdAt: new Date("2026-12-31T00:00:00Z"),
    fiscalPeriodId: null,
    postedBy: { id: "user-1", username: "staff", fullName: "Staff User" },
    lines: overrides.lines.map((l, idx) => ({
      id: `${overrides.id}-l${idx}`,
      journalEntryId: overrides.id,
      lineNumber: idx + 1,
      accountId: l.accountId,
      cashAccountId: null,
      debit: new Decimal(l.debit) as any,
      credit: new Decimal(l.credit) as any,
      narration: l.narration ?? overrides.description,
      account: {
        id: l.accountId,
        code: l.code,
        name: l.code,
        accountType: l.code.startsWith("1") ? "ASSET" : "LIABILITY",
      } as any,
    })),
  } as any;
}

describe("Unified single-account cash & bank classification", () => {
  it("combines cash and bank savings deposits into savingsDeposit and totalReceived", () => {
    const entries = [
      makeEntry({
        id: "e1",
        entryNumber: "JV-001",
        sourceModule: "SAVINGS",
        sourceType: "SAVINGS_DEPOSIT",
        description: "Savings deposit via cash",
        lines: [
          { accountId: COA_CASH, code: "1001", debit: 500, credit: 0 },
          { accountId: COA_SAVINGS, code: "2001", debit: 0, credit: 500 },
        ],
      }),
      makeEntry({
        id: "e2",
        entryNumber: "JV-002",
        sourceModule: "SAVINGS",
        sourceType: "SAVINGS_DEPOSIT",
        description: "Savings deposit via bank",
        lines: [
          { accountId: COA_BANK, code: "1002", debit: 750, credit: 0 },
          { accountId: COA_SAVINGS, code: "2001", debit: 0, credit: 750 },
        ],
      }),
    ];

    const res = classifyEntriesForAccount(entries, ALL_CASH_COA, ALL_CASH_COA, true);
    expect(res.savingsDeposit.toFixed(2)).toBe("1250.00");
    expect(res.totalReceived.toFixed(2)).toBe("1250.00");
    expect(res.totalPayment.toFixed(2)).toBe("0.00");
    expect(res.transactions).toHaveLength(2);
    expect(res.transactions?.every((t) => t.category === "Savings Deposit")).toBe(true);
  });

  it("skips internal transfers between legacy cash and bank accounts in unified mode", () => {
    const entries = [
      makeEntry({
        id: "e-xfer",
        entryNumber: "JV-003",
        sourceModule: "MANUAL",
        sourceType: "BANK_TRANSFER",
        description: "Internal transfer Cash -> Bank",
        lines: [
          { accountId: COA_BANK, code: "1002", debit: 1000, credit: 0 },
          { accountId: COA_CASH, code: "1001", debit: 0, credit: 1000 },
        ],
      }),
      makeEntry({
        id: "e-disb",
        entryNumber: "JV-004",
        sourceModule: "LOANS",
        sourceType: "LOAN_DISBURSEMENT",
        description: "Loan disbursement",
        lines: [
          { accountId: COA_LOAN, code: "1201", debit: 2000, credit: 0 },
          { accountId: COA_BANK, code: "1002", debit: 0, credit: 2000 },
        ],
      }),
    ];

    const res = classifyEntriesForAccount(entries, ALL_CASH_COA, ALL_CASH_COA, true);
    expect(res.bankTransferReceived.toFixed(2)).toBe("0.00");
    expect(res.bankTransferPayment.toFixed(2)).toBe("0.00");
    expect(res.totalReceived.toFixed(2)).toBe("0.00");
    expect(res.loanPayment.toFixed(2)).toBe("2000.00");
    expect(res.totalPayment.toFixed(2)).toBe("2000.00");
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions?.[0]?.entryNumber).toBe("JV-004");
  });
});

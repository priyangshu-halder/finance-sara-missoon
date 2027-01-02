import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { recordAuditEvent } from "@/modules/audit/audit-service";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import {
  requireAnyPermission,
  requireOrganizationScope,
  requirePermission,
  requireSuperAdmin,
} from "@/lib/permissions/auth-guard";
import { AuthenticatedUser } from "@/lib/permissions/types";
import { postJournalEntry } from "@/modules/accounting/posting-service";
import { getTodayBusinessDate } from "@/lib/dates/dates";

export const OTHER_INCOME_ENTITY_TYPE = "OTHER_INCOME_ENTRY";
export const OTHER_INCOME_SOURCE_MODULE = "OTHER_INCOME";
export const SERVICE_CHARGE_PERCENT_SETTING_KEY = "other_income_service_charge_percent";

export type OtherIncomeType = "INVESTING" | "SERVICE_CHARGE" | "MISCELLANEOUS";
export type OtherIncomeStatus = "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
export type OtherIncomePaymentMethod = "CASH" | "BANK_TRANSFER" | "UPI" | "CHEQUE";

export const OTHER_INCOME_COA_DEFS: Record<
  OtherIncomeType,
  { code: string; name: string; description: string; sourceType: string }
> = {
  INVESTING: {
    code: "4005",
    name: "Investing Income",
    description: "Cash received from investors and external capital sources",
    sourceType: "INVESTING_INCOME",
  },
  SERVICE_CHARGE: {
    code: "4006",
    name: "Service Charge Income",
    description: "Service charges collected on manual amounts or loan references",
    sourceType: "SERVICE_CHARGE_INCOME",
  },
  MISCELLANEOUS: {
    code: "4007",
    name: "Miscellaneous Income",
    description: "Miscellaneous cash received for other operational purposes",
    sourceType: "MISCELLANEOUS_INCOME",
  },
};

export const OTHER_INCOME_READ_PERMISSIONS = [
  "expense.view",
  "expense.create",
  "expense.approve",
  "accounting.ledger.read",
  "savings.withdrawal.approve",
  "deposit.product.manage",
] as const;

export const OTHER_INCOME_MAKER_PERMISSION = "expense.create";
export const OTHER_INCOME_CHECKER_PERMISSION = "expense.approve";

const decimalPositiveString = z
  .string()
  .trim()
  .refine((v) => {
    try {
      return v.length > 0 && new Decimal(v).gt(0);
    } catch {
      return false;
    }
  }, "Amount must be a positive number");

const decimalPercentString = z
  .string()
  .trim()
  .refine((v) => {
    try {
      const d = new Decimal(v);
      return v.length > 0 && d.gte(0) && d.lte(100);
    } catch {
      return false;
    }
  }, "Percentage must be between 0 and 100");

const submitOtherIncomeSchema = z.object({
  organizationId: z.string().uuid(),
  incomeType: z.enum(["INVESTING", "SERVICE_CHARGE", "MISCELLANEOUS"]),
  amount: decimalPositiveString,
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD").optional(),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "UPI", "CHEQUE"]).default("CASH"),
  cashAccountId: z.string().uuid().optional(),
  sourceName: z.string().trim().max(150).optional(),
  description: z.string().trim().max(400).optional(),
  referenceNo: z.string().trim().max(100).optional(),
  calculationMode: z.enum(["MANUAL", "LOAN_LOOKUP"]).optional(),
  baseAmount: z.string().trim().optional(),
  appliedPercent: z.string().trim().optional(),
  loanReferenceNumber: z.string().trim().max(80).optional(),
});

const approveOtherIncomeSchema = z.object({
  organizationId: z.string().uuid(),
  requestId: z.string().uuid(),
  reason: z.string().trim().max(300).optional(),
});

const rejectOtherIncomeSchema = z.object({
  organizationId: z.string().uuid(),
  requestId: z.string().uuid(),
  reason: z.string().trim().min(3, "Rejection reason must be at least 3 characters").max(300),
});

const updateServiceChargePercentSchema = z.object({
  organizationId: z.string().uuid(),
  percent: decimalPercentString,
});

interface OtherIncomePayloadSnapshot {
  kind: "OTHER_INCOME_REQUEST";
  entryId: string;
  incomeType: OtherIncomeType;
  amount: string;
  businessDate: string;
  paymentMethod: OtherIncomePaymentMethod;
  cashAccountId: string;
  cashAccountLabel: string;
  coaCode: string;
  coaName: string;
  sourceName: string | null;
  description: string;
  referenceNo: string | null;
  calculationMode: "MANUAL" | "LOAN_LOOKUP" | null;
  baseAmount: string | null;
  appliedPercent: string | null;
  loanReferenceNumber: string | null;
}

interface OtherIncomeDecisionSnapshot {
  kind: "OTHER_INCOME_DECISION";
  requestId: string;
  decision: "APPROVED" | "REJECTED";
  comments: string | null;
  journalEntryId: string | null;
}

export interface OtherIncomeEntryItem {
  id: string;
  entryId: string;
  incomeType: OtherIncomeType;
  amount: string;
  businessDate: string;
  paymentMethod: OtherIncomePaymentMethod;
  cashAccountId: string;
  cashAccountLabel: string;
  coaCode: string;
  coaName: string;
  sourceName: string | null;
  description: string;
  referenceNo: string | null;
  calculationMode: "MANUAL" | "LOAN_LOOKUP" | null;
  baseAmount: string | null;
  appliedPercent: string | null;
  loanReferenceNumber: string | null;
  status: OtherIncomeStatus;
  makerId: string | null;
  makerName: string;
  requestedAt: string;
  checkerId: string | null;
  checkerName: string | null;
  reviewedAt: string | null;
  reviewComments: string | null;
  journalEntryId: string | null;
}

export interface LoanAmountLookupItem {
  id: string;
  loanAccountNumber: string;
  customerName: string;
  customerCode: string;
  principalDisbursed: string;
  status: string;
}

function parseJsonObject<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as T) : null;
  } catch {
    return null;
  }
}

/**
 * Computes a percentage of a base amount using exact decimal arithmetic, rounded half-up to 2 decimal places.
 */
export function calculateServiceChargeAmount(baseAmount: string, percent: string): string {
  const base = new Decimal(baseAmount);
  const pct = new Decimal(percent);
  return base.times(pct).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

async function resolvePrimaryCashAccount(
  db: Prisma.TransactionClient | typeof prisma,
  organizationId: string,
  cashAccountId?: string | null
) {
  let cashAccount = null;
  if (cashAccountId) {
    cashAccount = await db.cashAccount.findUnique({
      where: { id: cashAccountId },
      select: {
        id: true,
        organizationId: true,
        chartOfAccountId: true,
        code: true,
        name: true,
        isActive: true,
      },
    });
    if (!cashAccount || cashAccount.organizationId !== organizationId) {
      throw new NotFoundError("CashAccount", cashAccountId);
    }
    if (!cashAccount.isActive) {
      throw new ValidationError("Selected Cash/Bank account is inactive");
    }
  } else {
    cashAccount =
      (await db.cashAccount.findFirst({
        where: { organizationId, isActive: true, accountType: "CASH" },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          organizationId: true,
          chartOfAccountId: true,
          code: true,
          name: true,
          isActive: true,
        },
      })) ||
      (await db.cashAccount.findFirst({
        where: { organizationId, isActive: true },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          organizationId: true,
          chartOfAccountId: true,
          code: true,
          name: true,
          isActive: true,
        },
      }));
  }

  if (!cashAccount) {
    throw new NotFoundError("CashAccount", "primary cash vault");
  }
  return cashAccount;
}

/**
 * Ensures the dedicated Chart of Accounts entries (4005, 4006, 4007) exist for an organization.
 * Existing accounts are never altered.
 */
export async function ensureOtherIncomeAccounts(
  tx: Prisma.TransactionClient | typeof prisma,
  organizationId: string
) {
  const defs = Object.values(OTHER_INCOME_COA_DEFS);
  const result = new Map<string, { id: string; code: string; name: string }>();

  for (const def of defs) {
    let coa = await tx.chartOfAccount.findUnique({
      where: { organizationId_code: { organizationId, code: def.code } },
      select: { id: true, code: true, name: true },
    });

    if (!coa) {
      try {
        coa = await tx.chartOfAccount.create({
          data: {
            organizationId,
            code: def.code,
            name: def.name,
            accountType: "INCOME",
            description: def.description,
            isActive: true,
          },
          select: { id: true, code: true, name: true },
        });
      } catch {
        // Handle concurrent creation race safely
        coa = await tx.chartOfAccount.findUnique({
          where: { organizationId_code: { organizationId, code: def.code } },
          select: { id: true, code: true, name: true },
        });
      }
    }

    if (coa) {
      result.set(def.code, coa);
    }
  }

  return result;
}

/**
 * Reads the global predefined service charge percentage for the organization (defaults to "0.00").
 */
export async function getServiceChargePercent(caller: AuthenticatedUser): Promise<string> {
  requireAnyPermission(caller, ...OTHER_INCOME_READ_PERMISSIONS);

  const setting = await prisma.businessSetting.findUnique({
    where: {
      organizationId_key: {
        organizationId: caller.organizationId,
        key: SERVICE_CHARGE_PERCENT_SETTING_KEY,
      },
    },
    select: { value: true },
  });

  if (!setting?.value) return "0.00";
  try {
    return new Decimal(setting.value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString();
  } catch {
    return "0.00";
  }
}

/**
 * Updates the global predefined service charge percentage. Restricted strictly to Superadmin.
 */
export async function updateServiceChargePercent(
  caller: AuthenticatedUser,
  input: z.input<typeof updateServiceChargePercentSchema>
): Promise<{ percent: string }> {
  requireOrganizationScope(caller, input.organizationId);
  requireSuperAdmin(caller);

  const parsed = updateServiceChargePercentSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid service charge percentage");
  }

  const normalized = new Decimal(parsed.data.percent)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    .toFixed(2);

  await prisma.businessSetting.upsert({
    where: {
      organizationId_key: {
        organizationId: parsed.data.organizationId,
        key: SERVICE_CHARGE_PERCENT_SETTING_KEY,
      },
    },
    create: {
      organizationId: parsed.data.organizationId,
      key: SERVICE_CHARGE_PERCENT_SETTING_KEY,
      value: normalized,
    },
    update: {
      value: normalized,
    },
  });

  await recordAuditEvent({
    organizationId: parsed.data.organizationId,
    actorId: caller.userId,
    action: "other_income.service_charge_percent.updated",
    entityType: "BusinessSetting",
    entityId: SERVICE_CHARGE_PERCENT_SETTING_KEY,
    metadata: { percent: normalized },
  });

  return { percent: normalized };
}

/**
 * Read-only loan amount lookup for auto-calculating service charges.
 * Returns only minimal non-sensitive fields; never mutates or links loan records.
 */
export async function searchLoansForServiceCharge(
  caller: AuthenticatedUser,
  search = ""
): Promise<LoanAmountLookupItem[]> {
  requireAnyPermission(
    caller,
    OTHER_INCOME_MAKER_PERMISSION,
    OTHER_INCOME_CHECKER_PERMISSION,
    "loan.account.read"
  );

  const q = search.trim();
  const loans = await prisma.loanAccount.findMany({
    where: {
      organizationId: caller.organizationId,
      ...(q
        ? {
            OR: [
              { loanAccountNumber: { contains: q } },
              { customer: { fullName: { contains: q } } },
              { customer: { customerCode: { contains: q } } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      loanAccountNumber: true,
      principalDisbursed: true,
      status: true,
      customer: {
        select: {
          fullName: true,
          customerCode: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 25,
  });

  return loans.map((l) => ({
    id: l.id,
    loanAccountNumber: l.loanAccountNumber,
    customerName: l.customer.fullName,
    customerCode: l.customer.customerCode,
    principalDisbursed: l.principalDisbursed,
    status: l.status,
  }));
}

/**
 * Maker submits an Other Income entry (Investing / Service Charge / Miscellaneous)
 * for checker verification. Does NOT post to the General Ledger or move cash balances.
 */
export async function submitOtherIncomeRequest(
  caller: AuthenticatedUser,
  input: z.input<typeof submitOtherIncomeSchema>
): Promise<OtherIncomeEntryItem> {
  requireOrganizationScope(caller, input.organizationId);
  requirePermission(caller, OTHER_INCOME_MAKER_PERMISSION);

  const parsed = submitOtherIncomeSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid other income entry");
  }

  const payload = parsed.data;
  const businessDate = payload.businessDate || getTodayBusinessDate();
  const amountDec = new Decimal(payload.amount).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  if (amountDec.lte(0)) {
    throw new ValidationError("Amount must be greater than zero");
  }

  const sourceName = payload.sourceName?.trim() || null;
  let description = payload.description?.trim() || "";

  if (payload.incomeType === "INVESTING") {
    if (!sourceName) {
      throw new ValidationError("Source / investor name is required for Investing income");
    }
    if (!description) {
      description = `Investing income received from ${sourceName}`;
    }
  } else if (payload.incomeType === "MISCELLANEOUS") {
    if (!description) {
      throw new ValidationError("Purpose / description is required for Miscellaneous income");
    }
  } else if (payload.incomeType === "SERVICE_CHARGE") {
    if (!description) {
      description = payload.loanReferenceNumber
        ? `Service charge for loan ${payload.loanReferenceNumber}`
        : "Service charge received";
    }
  }

  // Validate base amount and percentage if provided (for audit display only)
  let baseAmountNormalized: string | null = null;
  let appliedPercentNormalized: string | null = null;
  if (payload.incomeType === "SERVICE_CHARGE") {
    if (payload.baseAmount && payload.baseAmount.length > 0) {
      let baseDec: Decimal;
      try {
        baseDec = new Decimal(payload.baseAmount);
      } catch {
        throw new ValidationError("Base amount must be a valid number");
      }
      if (baseDec.lte(0)) {
        throw new ValidationError("Base amount must be greater than zero");
      }
      baseAmountNormalized = baseDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
    }

    if (payload.appliedPercent && payload.appliedPercent.length > 0) {
      let pctDec: Decimal;
      try {
        pctDec = new Decimal(payload.appliedPercent);
      } catch {
        throw new ValidationError("Percentage must be a valid number");
      }
      if (pctDec.lt(0) || pctDec.gt(100)) {
        throw new ValidationError("Percentage must be between 0 and 100");
      }
      appliedPercentNormalized = pctDec.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(2);
    }
  }

  const cashAccount = await resolvePrimaryCashAccount(
    prisma,
    payload.organizationId,
    payload.cashAccountId
  );

  const coaDef = OTHER_INCOME_COA_DEFS[payload.incomeType];
  const entryId = crypto.randomUUID();

  const snapshot: OtherIncomePayloadSnapshot = {
    kind: "OTHER_INCOME_REQUEST",
    entryId,
    incomeType: payload.incomeType,
    amount: amountDec.toFixed(4),
    businessDate,
    paymentMethod: payload.paymentMethod,
    cashAccountId: cashAccount.id,
    cashAccountLabel: `${cashAccount.name} (${cashAccount.code})`,
    coaCode: coaDef.code,
    coaName: coaDef.name,
    sourceName,
    description,
    referenceNo: payload.referenceNo?.trim() || null,
    calculationMode:
      payload.incomeType === "SERVICE_CHARGE" ? payload.calculationMode || "MANUAL" : null,
    baseAmount: baseAmountNormalized,
    appliedPercent: appliedPercentNormalized,
    loanReferenceNumber:
      payload.incomeType === "SERVICE_CHARGE"
        ? payload.loanReferenceNumber?.trim() || null
        : null,
  };

  const historyRow = await prisma.approvalHistory.create({
    data: {
      organizationId: payload.organizationId,
      entityType: OTHER_INCOME_ENTITY_TYPE,
      entityId: entryId,
      action: "SUBMIT",
      statusBefore: null,
      statusAfter: "PENDING_APPROVAL",
      makerId: caller.userId,
      comments: JSON.stringify(snapshot),
    },
    include: {
      maker: { select: { id: true, fullName: true, username: true } },
    },
  });

  await recordAuditEvent({
    organizationId: payload.organizationId,
    actorId: caller.userId,
    action: "other_income.requested",
    entityType: "OtherIncomeEntry",
    entityId: entryId,
    metadata: {
      requestId: historyRow.id,
      incomeType: payload.incomeType,
      amount: snapshot.amount,
      businessDate,
      paymentMethod: payload.paymentMethod,
      cashAccountId: cashAccount.id,
      coaCode: coaDef.code,
      loanReferenceNumber: snapshot.loanReferenceNumber,
    },
  });

  return {
    id: historyRow.id,
    entryId,
    incomeType: snapshot.incomeType,
    amount: snapshot.amount,
    businessDate: snapshot.businessDate,
    paymentMethod: snapshot.paymentMethod,
    cashAccountId: snapshot.cashAccountId,
    cashAccountLabel: snapshot.cashAccountLabel,
    coaCode: snapshot.coaCode,
    coaName: snapshot.coaName,
    sourceName: snapshot.sourceName,
    description: snapshot.description,
    referenceNo: snapshot.referenceNo,
    calculationMode: snapshot.calculationMode,
    baseAmount: snapshot.baseAmount,
    appliedPercent: snapshot.appliedPercent,
    loanReferenceNumber: snapshot.loanReferenceNumber,
    status: "PENDING_APPROVAL",
    makerId: historyRow.makerId,
    makerName: historyRow.maker?.fullName || historyRow.maker?.username || caller.fullName,
    requestedAt: historyRow.createdAt.toISOString(),
    checkerId: null,
    checkerName: null,
    reviewedAt: null,
    reviewComments: null,
    journalEntryId: null,
  };
}

/**
 * Lists Other Income entries (pending first, then newest decided) for the caller's organization.
 */
export async function getOtherIncomeEntries(
  caller: AuthenticatedUser,
  options: {
    status?: "ALL" | OtherIncomeStatus;
    incomeType?: "ALL" | OtherIncomeType;
    search?: string;
    limit?: number;
  } = {}
): Promise<OtherIncomeEntryItem[]> {
  requireAnyPermission(caller, ...OTHER_INCOME_READ_PERMISSIONS);

  const historyRows = await prisma.approvalHistory.findMany({
    where: {
      organizationId: caller.organizationId,
      entityType: OTHER_INCOME_ENTITY_TYPE,
    },
    include: {
      maker: { select: { id: true, fullName: true, username: true } },
      checker: { select: { id: true, fullName: true, username: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: Math.min(Math.max(options.limit ?? 200, 1), 500),
  });

  const decisionByRequestId = new Map<
    string,
    { row: (typeof historyRows)[number]; decision: OtherIncomeDecisionSnapshot }
  >();

  for (const row of historyRows) {
    if (row.action !== "APPROVE" && row.action !== "REJECT") continue;
    const parsed = parseJsonObject<OtherIncomeDecisionSnapshot>(row.comments);
    if (parsed?.kind === "OTHER_INCOME_DECISION" && parsed.requestId) {
      if (!decisionByRequestId.has(parsed.requestId)) {
        decisionByRequestId.set(parsed.requestId, { row, decision: parsed });
      }
    }
  }

  const query = options.search?.trim().toLowerCase() || "";
  const items: OtherIncomeEntryItem[] = [];

  for (const row of historyRows) {
    if (row.action !== "SUBMIT") continue;
    const snapshot = parseJsonObject<OtherIncomePayloadSnapshot>(row.comments);
    if (!snapshot || snapshot.kind !== "OTHER_INCOME_REQUEST") continue;

    const matched = decisionByRequestId.get(row.id);
    const status: OtherIncomeStatus = matched
      ? matched.decision.decision === "APPROVED"
        ? "APPROVED"
        : "REJECTED"
      : "PENDING_APPROVAL";

    if (options.status && options.status !== "ALL" && status !== options.status) {
      continue;
    }
    if (
      options.incomeType &&
      options.incomeType !== "ALL" &&
      snapshot.incomeType !== options.incomeType
    ) {
      continue;
    }
    if (query) {
      const hay = [
        snapshot.sourceName || "",
        snapshot.description || "",
        snapshot.referenceNo || "",
        snapshot.loanReferenceNumber || "",
        snapshot.cashAccountLabel || "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(query)) continue;
    }

    items.push({
      id: row.id,
      entryId: snapshot.entryId,
      incomeType: snapshot.incomeType,
      amount: snapshot.amount,
      businessDate: snapshot.businessDate,
      paymentMethod: snapshot.paymentMethod,
      cashAccountId: snapshot.cashAccountId,
      cashAccountLabel: snapshot.cashAccountLabel,
      coaCode: snapshot.coaCode,
      coaName: snapshot.coaName,
      sourceName: snapshot.sourceName,
      description: snapshot.description,
      referenceNo: snapshot.referenceNo,
      calculationMode: snapshot.calculationMode,
      baseAmount: snapshot.baseAmount,
      appliedPercent: snapshot.appliedPercent,
      loanReferenceNumber: snapshot.loanReferenceNumber,
      status,
      makerId: row.makerId,
      makerName: row.maker?.fullName || row.maker?.username || "Staff",
      requestedAt: row.createdAt.toISOString(),
      checkerId: matched?.row.checkerId ?? null,
      checkerName: matched
        ? matched.row.checker?.fullName || matched.row.checker?.username || "Checker"
        : null,
      reviewedAt: matched ? matched.row.createdAt.toISOString() : null,
      reviewComments: matched?.decision.comments ?? null,
      journalEntryId: matched?.decision.journalEntryId ?? null,
    });
  }

  items.sort((a, b) => {
    const aPending = a.status === "PENDING_APPROVAL" ? 0 : 1;
    const bPending = b.status === "PENDING_APPROVAL" ? 0 : 1;
    if (aPending !== bPending) return aPending - bPending;
    return b.requestedAt.localeCompare(a.requestedAt);
  });

  return items;
}

/**
 * Checker approves a pending Other Income entry and posts a balanced journal entry:
 *   Dr Receiving Cash/Bank Account
 *   Cr Dedicated Income Account (4005 Investing / 4006 Service Charge / 4007 Miscellaneous)
 */
export async function approveOtherIncomeRequest(
  caller: AuthenticatedUser,
  input: z.input<typeof approveOtherIncomeSchema>
) {
  requireOrganizationScope(caller, input.organizationId);
  requirePermission(caller, OTHER_INCOME_CHECKER_PERMISSION);

  const parsed = approveOtherIncomeSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid approval request");
  }
  const payload = parsed.data;

  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; entityType: string; entityId: string; action: string }>
    >`SELECT id, organizationId, entityType, entityId, action FROM approval_history WHERE id = ${payload.requestId} FOR UPDATE`;

    if (
      !locked ||
      locked.organizationId !== payload.organizationId ||
      locked.entityType !== OTHER_INCOME_ENTITY_TYPE ||
      locked.action !== "SUBMIT"
    ) {
      throw new NotFoundError("OtherIncomeRequest", payload.requestId);
    }

    const existingDecision = await tx.approvalHistory.findFirst({
      where: {
        organizationId: payload.organizationId,
        entityType: OTHER_INCOME_ENTITY_TYPE,
        entityId: locked.entityId,
        action: { in: ["APPROVE", "REJECT"] },
      },
    });

    if (existingDecision) {
      throw new ValidationError("This other income request has already been reviewed");
    }

    const submitRow = await tx.approvalHistory.findUnique({
      where: { id: locked.id },
    });
    if (!submitRow) {
      throw new NotFoundError("OtherIncomeRequest", payload.requestId);
    }

    if (
      submitRow.makerId &&
      submitRow.makerId === caller.userId &&
      !caller.isOrgAdmin &&
      !caller.isSuperAdmin
    ) {
      throw new ForbiddenError(
        "Makers cannot approve other income entries they submitted under separation-of-duties policy"
      );
    }

    const snapshot = parseJsonObject<OtherIncomePayloadSnapshot>(submitRow.comments);
    if (!snapshot || snapshot.kind !== "OTHER_INCOME_REQUEST") {
      throw new ValidationError("Stored other income request payload is invalid");
    }

    const cashAccount = await resolvePrimaryCashAccount(
      tx,
      payload.organizationId,
      snapshot.cashAccountId
    );

    const coaDef = OTHER_INCOME_COA_DEFS[snapshot.incomeType];
    const coaMap = await ensureOtherIncomeAccounts(tx, payload.organizationId);
    const incomeCoa = coaMap.get(coaDef.code);
    if (!incomeCoa) {
      throw new NotFoundError("ChartOfAccount", `${coaDef.code} (${coaDef.name})`);
    }

    const amountDec = new Decimal(snapshot.amount);
    if (amountDec.lte(0)) {
      throw new ValidationError("Amount must be greater than zero");
    }

    const journalDescription = snapshot.sourceName
      ? `${coaDef.name}: ${snapshot.description} (Source: ${snapshot.sourceName})`
      : `${coaDef.name}: ${snapshot.description}`;

    const journal = await postJournalEntry(
      caller,
      {
        organizationId: payload.organizationId,
        businessDate: snapshot.businessDate,
        sourceModule: OTHER_INCOME_SOURCE_MODULE,
        sourceType: coaDef.sourceType,
        sourceId: snapshot.entryId,
        description: journalDescription,
        idempotencyKey: `OI-${snapshot.entryId}`,
        lines: [
          {
            accountId: cashAccount.chartOfAccountId,
            cashAccountId: cashAccount.id,
            debit: amountDec,
            credit: 0,
            narration: `${journalDescription} [${snapshot.paymentMethod}${snapshot.referenceNo ? ` #${snapshot.referenceNo}` : ""}]`,
          },
          {
            accountId: incomeCoa.id,
            debit: 0,
            credit: amountDec,
            narration: journalDescription,
          },
        ],
      },
      tx
    );

    const decision: OtherIncomeDecisionSnapshot = {
      kind: "OTHER_INCOME_DECISION",
      requestId: submitRow.id,
      decision: "APPROVED",
      comments: payload.reason?.trim() || null,
      journalEntryId: journal.id,
    };

    await tx.approvalHistory.create({
      data: {
        organizationId: payload.organizationId,
        entityType: OTHER_INCOME_ENTITY_TYPE,
        entityId: snapshot.entryId,
        action: "APPROVE",
        statusBefore: "PENDING_APPROVAL",
        statusAfter: "APPROVED",
        makerId: submitRow.makerId,
        checkerId: caller.userId,
        comments: JSON.stringify(decision),
      },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action: "other_income.approved",
        entityType: "OtherIncomeEntry",
        entityId: snapshot.entryId,
        metadata: {
          requestId: submitRow.id,
          makerId: submitRow.makerId,
          incomeType: snapshot.incomeType,
          amount: snapshot.amount,
          coaCode: coaDef.code,
          journalEntryId: journal.id,
          reason: payload.reason?.trim() || null,
        },
      },
      tx
    );

    return {
      id: submitRow.id,
      entryId: snapshot.entryId,
      status: "APPROVED" as const,
      journalEntryId: journal.id,
    };
  });
}

/**
 * Checker rejects a pending Other Income entry without posting to the General Ledger.
 */
export async function rejectOtherIncomeRequest(
  caller: AuthenticatedUser,
  input: z.input<typeof rejectOtherIncomeSchema>
) {
  requireOrganizationScope(caller, input.organizationId);
  requirePermission(caller, OTHER_INCOME_CHECKER_PERMISSION);

  const parsed = rejectOtherIncomeSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid rejection request");
  }
  const payload = parsed.data;

  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; entityType: string; entityId: string; action: string }>
    >`SELECT id, organizationId, entityType, entityId, action FROM approval_history WHERE id = ${payload.requestId} FOR UPDATE`;

    if (
      !locked ||
      locked.organizationId !== payload.organizationId ||
      locked.entityType !== OTHER_INCOME_ENTITY_TYPE ||
      locked.action !== "SUBMIT"
    ) {
      throw new NotFoundError("OtherIncomeRequest", payload.requestId);
    }

    const existingDecision = await tx.approvalHistory.findFirst({
      where: {
        organizationId: payload.organizationId,
        entityType: OTHER_INCOME_ENTITY_TYPE,
        entityId: locked.entityId,
        action: { in: ["APPROVE", "REJECT"] },
      },
    });

    if (existingDecision) {
      throw new ValidationError("This other income request has already been reviewed");
    }

    const submitRow = await tx.approvalHistory.findUnique({
      where: { id: locked.id },
    });
    if (!submitRow) {
      throw new NotFoundError("OtherIncomeRequest", payload.requestId);
    }

    if (
      submitRow.makerId &&
      submitRow.makerId === caller.userId &&
      !caller.isOrgAdmin &&
      !caller.isSuperAdmin
    ) {
      throw new ForbiddenError(
        "Makers cannot reject other income entries they submitted under separation-of-duties policy"
      );
    }

    const decision: OtherIncomeDecisionSnapshot = {
      kind: "OTHER_INCOME_DECISION",
      requestId: submitRow.id,
      decision: "REJECTED",
      comments: payload.reason,
      journalEntryId: null,
    };

    const rejectionRow = await tx.approvalHistory.create({
      data: {
        organizationId: payload.organizationId,
        entityType: OTHER_INCOME_ENTITY_TYPE,
        entityId: locked.entityId,
        action: "REJECT",
        statusBefore: "PENDING_APPROVAL",
        statusAfter: "REJECTED",
        makerId: submitRow.makerId,
        checkerId: caller.userId,
        comments: JSON.stringify(decision),
      },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action: "other_income.rejected",
        entityType: "OtherIncomeEntry",
        entityId: locked.entityId,
        metadata: {
          requestId: submitRow.id,
          makerId: submitRow.makerId,
          reason: payload.reason,
        },
      },
      tx
    );

    return {
      id: submitRow.id,
      entryId: locked.entityId,
      status: "REJECTED" as const,
      rejectionId: rejectionRow.id,
    };
  });
}

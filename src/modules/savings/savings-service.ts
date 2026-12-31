import Decimal from "decimal.js";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { recordAuditEvent } from "@/modules/audit/audit-service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import {
  requireAnyPermission,
  requireOrganizationScope,
  requirePermission,
} from "@/lib/permissions/auth-guard";
import { AuthenticatedUser } from "@/lib/permissions/types";
import {
  postJournalEntry,
  reverseJournalEntry,
  JournalLineInput,
} from "@/modules/accounting/posting-service";
import { getTodayBusinessDate } from "@/lib/dates/dates";
import {
  validateDocumentAttachmentFile,
  saveSavingsAccountDocument,
} from "@/lib/storage/storage-provider";

export interface UploadedSavingsDocumentFile {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

const openSavingsAccountSchema = z.object({
  organizationId: z.string().uuid(),
  customerId: z.string().uuid(),
  accountNumber: z.string().min(3).max(60),
  productName: z.string().min(2).max(80).default("General Savings"),
  minBalance: z.string().refine((v) => Number(v) >= 0).default("0.0000"),
  interestRate: z.string().refine((v) => Number(v) >= 0).default("3.5000"),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  initialDepositAmount: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || (Number.isFinite(Number(v)) && Number(v) >= 0), "Initial deposit must be zero or greater"),
  initialDepositCashAccountId: z.string().uuid().optional(),
  initialDepositDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  requireApproval: z.boolean().optional().default(false),
});

const depositSchema = z.object({
  organizationId: z.string().uuid(),
  accountId: z.string().uuid(),
  amount: z.string().refine((v) => Number(v) > 0, "Deposit amount must be positive"),
  transactionRef: z.string().min(3).max(60),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  cashAccountId: z.string().uuid().optional(),
  note: z.string().trim().max(200).optional(),
  requireApproval: z.boolean().optional().default(false),
});

const withdrawalSchema = z.object({
  organizationId: z.string().uuid(),
  accountId: z.string().uuid(),
  amount: z.string().refine((v) => Number(v) > 0, "Withdrawal amount must be positive"),
  transactionRef: z.string().min(3).max(60),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  cashAccountId: z.string().uuid().optional(),
  note: z.string().trim().max(200).optional(),
  requireApproval: z.boolean().optional().default(false),
});

const approveSavingsAccountSchema = z.object({
  organizationId: z.string().uuid(),
  accountId: z.string().uuid(),
  reason: z.string().trim().max(250).optional(),
});

const rejectSavingsAccountSchema = z.object({
  organizationId: z.string().uuid(),
  accountId: z.string().uuid(),
  reason: z.string().trim().min(3, "Rejection reason must be at least 3 characters").max(300),
});

const approveSavingsTransactionSchema = z.object({
  organizationId: z.string().uuid(),
  transactionId: z.string().uuid(),
  reason: z.string().trim().max(250).optional(),
});

const rejectSavingsTransactionSchema = z.object({
  organizationId: z.string().uuid(),
  transactionId: z.string().uuid(),
  reason: z.string().trim().min(3, "Rejection reason must be at least 3 characters").max(300),
});

const reverseTransactionSchema = z.object({
  organizationId: z.string().uuid(),
  transactionId: z.string().uuid(),
  reversalReason: z.string().min(5).max(300),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const postInterestSchema = z.object({
  organizationId: z.string().uuid(),
  accountId: z.string().uuid(),
  accrualPeriod: z.string().regex(/^\d{4}-\d{2}$/), // e.g. "2026-10"
  calculationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  daysCount: z.number().int().min(1).max(366).default(30),
});

/**
 * Opens a new savings account for a registered member.
 */
export async function openSavingsAccount(
  caller: AuthenticatedUser,
  input: z.input<typeof openSavingsAccountSchema>,
  files?: UploadedSavingsDocumentFile[]
) {
  requireOrganizationScope(caller, input.organizationId);
  requireAnyPermission(caller, "savings.account.manage", "savings.account.create");

  const parsed = openSavingsAccountSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid savings account payload");
  }

  const payload = parsed.data;

  // Validate files before modifying database
  if (files && files.length > 0) {
    for (const file of files) {
      validateDocumentAttachmentFile(file.fileName, file.mimeType, file.buffer.length);
    }
  }

  const customer = await prisma.customer.findUnique({ where: { id: payload.customerId } });
  if (!customer || customer.organizationId !== payload.organizationId) {
    throw new NotFoundError("Customer", payload.customerId);
  }

  const initialDeposit = payload.initialDepositAmount
    ? new Decimal(payload.initialDepositAmount)
    : new Decimal(0);
  const initialDepositDate = payload.initialDepositDate || getTodayBusinessDate();

  // Enforce one savings account per customer atomically (concurrency-safe)
  const account = await prisma.$transaction(
    async (tx) => {
      const existingCustomerAccount = await tx.savingsAccount.findFirst({
        where: {
          organizationId: payload.organizationId,
          customerId: payload.customerId,
          status: { not: "REJECTED" },
        },
        select: { id: true, accountNumber: true },
      });

      if (existingCustomerAccount) {
        throw new ConflictError(
          `Customer already has a savings account (${existingCustomerAccount.accountNumber}). Only one savings account is allowed per customer.`
        );
      }

      const existingAccount = await tx.savingsAccount.findFirst({
        where: { organizationId: payload.organizationId, accountNumber: payload.accountNumber },
        select: { id: true },
      });

      if (existingAccount) {
        throw new ValidationError("Savings account number already exists");
      }

      const createdAccount = await tx.savingsAccount.create({
        data: {
          organizationId: payload.organizationId,
          customerId: payload.customerId,
          accountNumber: payload.accountNumber,
          productName: payload.productName,
          minBalance: payload.minBalance,
          interestRate: payload.interestRate,
          balance:
            payload.requireApproval || initialDeposit.lte(0)
              ? "0.0000"
              : initialDeposit.toFixed(4),
          status: payload.requireApproval ? "PENDING_APPROVAL" : payload.status,
        },
        include: {
          customer: true,
          documents: true,
        },
      });

      if (payload.requireApproval) {
        if (initialDeposit.gt(0)) {
          const initRef = `INIT-${createdAccount.accountNumber}`;
          await tx.savingsTransaction.create({
            data: {
              organizationId: payload.organizationId,
              accountId: createdAccount.id,
              type: "DEPOSIT",
              amount: initialDeposit.toFixed(4),
              balanceAfter: "0.0000",
              businessDate: initialDepositDate,
              transactionRef: initRef,
              status: "PENDING_APPROVAL",
              note: "Initial deposit on account opening (pending checker approval)",
            },
          });
        }

        await tx.approvalHistory.create({
          data: {
            organizationId: payload.organizationId,
            entityType: "SAVINGS_ACCOUNT",
            entityId: createdAccount.id,
            action: "SUBMIT",
            statusBefore: null,
            statusAfter: "PENDING_APPROVAL",
            makerId: caller.userId,
            comments: initialDeposit.gt(0)
              ? `Account opening submitted with initial deposit ₹${initialDeposit.toFixed(2)}`
              : "Account opening submitted for checker approval",
          },
        });
      } else if (initialDeposit.gt(0)) {
        const cashAccount = payload.initialDepositCashAccountId
          ? await tx.cashAccount.findUnique({ where: { id: payload.initialDepositCashAccountId } })
          : (await tx.cashAccount.findFirst({
              where: { organizationId: payload.organizationId, isActive: true, accountType: "CASH" },
              orderBy: { createdAt: "asc" },
            })) ||
            (await tx.cashAccount.findFirst({
              where: { organizationId: payload.organizationId, isActive: true },
              orderBy: { createdAt: "asc" },
            }));

        if (!cashAccount || cashAccount.organizationId !== payload.organizationId) {
          throw new NotFoundError(
            "CashAccount",
            payload.initialDepositCashAccountId ?? "default active cash account"
          );
        }

        const savingsCoa = await tx.chartOfAccount.findUnique({
          where: { organizationId_code: { organizationId: payload.organizationId, code: "2001" } },
        });

        if (!savingsCoa) {
          throw new NotFoundError("ChartOfAccount", "2001 (Member Savings Deposit Liability)");
        }

        const initRef = `INIT-${createdAccount.accountNumber}`;
        const journal = await postJournalEntry(
          caller,
          {
            organizationId: payload.organizationId,
            businessDate: initialDepositDate,
            sourceModule: "SAVINGS",
            sourceType: "SAVINGS_DEPOSIT",
            sourceId: createdAccount.id,
            description: `Initial savings deposit (${initRef}) for ${createdAccount.accountNumber}`,
            idempotencyKey: `SAV-INIT-${createdAccount.id}`,
            lines: [
              {
                accountId: cashAccount.chartOfAccountId,
                cashAccountId: cashAccount.id,
                debit: initialDeposit,
                credit: 0,
                narration: `Initial savings deposit (${initRef}) - ${createdAccount.accountNumber}`,
              },
              {
                accountId: savingsCoa.id,
                debit: 0,
                credit: initialDeposit,
                narration: `Savings liability credit for ${createdAccount.customer.fullName} (${createdAccount.accountNumber})`,
              },
            ],
          },
          tx
        );

        await tx.savingsTransaction.create({
          data: {
            organizationId: payload.organizationId,
            accountId: createdAccount.id,
            type: "DEPOSIT",
            amount: initialDeposit.toFixed(4),
            balanceAfter: initialDeposit.toFixed(4),
            businessDate: initialDepositDate,
            transactionRef: initRef,
            cashAccountId: cashAccount.id,
            journalEntryId: journal.id,
            status: "POSTED",
            note: "Initial deposit on account opening",
          },
        });
      }

      return createdAccount;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  if (files && files.length > 0) {
    for (const file of files) {
      const stored = await saveSavingsAccountDocument(payload.organizationId, account.id, file);
      await prisma.savingsAccountDocument.create({
        data: {
          organizationId: payload.organizationId,
          accountId: account.id,
          fileName: stored.fileName,
          storagePath: stored.storagePath,
          mimeType: stored.mimeType,
          fileSize: stored.fileSize,
        },
      });
    }
  }

  await recordAuditEvent({
    organizationId: payload.organizationId,
    actorId: caller.userId,
    action: payload.requireApproval ? "savings.account.submitted" : "savings.account.opened",
    entityType: "SavingsAccount",
    entityId: account.id,
    metadata: {
      accountNumber: payload.accountNumber,
      customerId: payload.customerId,
      productName: payload.productName,
      status: account.status,
      initialDepositAmount: initialDeposit.gt(0) ? initialDeposit.toFixed(4) : null,
      documentsCount: files?.length || 0,
    },
  });

  if (files && files.length > 0) {
    return prisma.savingsAccount.findUniqueOrThrow({
      where: { id: account.id },
      include: {
        customer: true,
        documents: true,
      },
    });
  }

  return account;
}

/**
 * Deposits funds into an active savings account, creates a savings transaction,
 * and atomically posts balanced General Ledger entries (Debit Cash, Credit Savings Liability).
 */
export async function depositToSavingsAccount(
  caller: AuthenticatedUser,
  input: z.input<typeof depositSchema>
) {
  requireOrganizationScope(caller, input.organizationId);
  requirePermission(caller, "savings.deposit.create");

  const parsed = depositSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid deposit request");
  }

  const payload = parsed.data;
  const businessDate = payload.businessDate || getTodayBusinessDate();

  return prisma.$transaction(async (tx) => {
    // Acquire row-level pessimistic lock for update
    const [lockedAccount] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; balance: string; minBalance: string | null; status: string }>
    >`SELECT id, organizationId, balance, minBalance, status FROM savings_accounts WHERE id = ${payload.accountId} FOR UPDATE`;

    if (!lockedAccount || lockedAccount.organizationId !== payload.organizationId) {
      throw new NotFoundError("SavingsAccount", payload.accountId);
    }

    if (lockedAccount.status !== "ACTIVE") {
      throw new ForbiddenError("Only active savings accounts can receive deposits");
    }

    const duplicateRef = await tx.savingsTransaction.findFirst({
      where: { organizationId: payload.organizationId, transactionRef: payload.transactionRef },
    });

    if (duplicateRef) {
      throw new ValidationError("Duplicate transaction reference is not allowed");
    }

    const account = await tx.savingsAccount.findUnique({
      where: { id: payload.accountId },
      include: { customer: true },
    });

    if (!account) {
      throw new NotFoundError("SavingsAccount", payload.accountId);
    }

    const depositAmount = new Decimal(payload.amount);
    const currentBalance = new Decimal(lockedAccount.balance);

    if (payload.requireApproval) {
      const pendingTx = await tx.savingsTransaction.create({
        data: {
          organizationId: payload.organizationId,
          accountId: payload.accountId,
          type: "DEPOSIT",
          amount: depositAmount.toFixed(4),
          balanceAfter: currentBalance.toFixed(4),
          businessDate,
          cashAccountId: payload.cashAccountId ?? null,
          journalEntryId: null,
          transactionRef: payload.transactionRef,
          note: payload.note ?? null,
          status: "PENDING_APPROVAL",
        },
        include: {
          account: true,
          cashAccount: true,
        },
      });

      await tx.approvalHistory.create({
        data: {
          organizationId: payload.organizationId,
          entityType: "SAVINGS_TRANSACTION",
          entityId: pendingTx.id,
          action: "SUBMIT",
          statusBefore: null,
          statusAfter: "PENDING_APPROVAL",
          makerId: caller.userId,
          comments: payload.note || `Savings deposit of ₹${depositAmount.toFixed(2)} submitted for approval`,
        },
      });

      await recordAuditEvent(
        {
          organizationId: payload.organizationId,
          actorId: caller.userId,
          action: "savings.deposit.submitted",
          entityType: "SavingsTransaction",
          entityId: pendingTx.id,
          metadata: {
            accountId: payload.accountId,
            amount: depositAmount.toFixed(4),
            transactionRef: payload.transactionRef,
            businessDate,
          },
        },
        tx
      );

      return pendingTx;
    }

    const balanceAfter = currentBalance.plus(depositAmount);

    let journalEntryId: string | null = null;
    let cashAccountIdToRecord: string | null = null;

    // Resolve primary Cash Account & Chart of Accounts (prefer CASH over legacy BANK)
    let cashAccount = null;
    if (payload.cashAccountId) {
      cashAccount = await tx.cashAccount.findUnique({ where: { id: payload.cashAccountId } });
      if (!cashAccount || cashAccount.organizationId !== payload.organizationId) {
        throw new NotFoundError("CashAccount", payload.cashAccountId);
      }
    } else {
      cashAccount =
        (await tx.cashAccount.findFirst({
          where: { organizationId: payload.organizationId, isActive: true, accountType: "CASH" },
          orderBy: { createdAt: "asc" },
        })) ||
        (await tx.cashAccount.findFirst({
          where: { organizationId: payload.organizationId, isActive: true },
          orderBy: { createdAt: "asc" },
        }));
    }

    if (!cashAccount) {
      throw new NotFoundError("CashAccount", "primary cash account");
    }

    cashAccountIdToRecord = cashAccount.id;

    // Lookup 2001 Member Savings Deposit Liability
    const savingsCoa = await tx.chartOfAccount.findUnique({
      where: { organizationId_code: { organizationId: payload.organizationId, code: "2001" } },
    });

    if (!savingsCoa) {
      throw new NotFoundError("ChartOfAccount", "2001 (Member Savings Deposit Liability)");
    }

    {
      const journalLines: JournalLineInput[] = [
        {
          accountId: cashAccount.chartOfAccountId,
          cashAccountId: cashAccount.id,
          debit: depositAmount,
          credit: 0,
          narration: `Member savings deposit (${payload.transactionRef}) - ${account.accountNumber}`,
        },
        {
          accountId: savingsCoa.id,
          debit: 0,
          credit: depositAmount,
          narration: `Savings liability credit for ${account.customer.fullName} (${account.accountNumber})`,
        },
      ];

      const journal = await postJournalEntry(
        caller,
        {
          organizationId: payload.organizationId,
          businessDate,
          sourceModule: "SAVINGS",
          sourceType: "SAVINGS_DEPOSIT",
          sourceId: account.id,
          description: `Savings deposit ${payload.transactionRef} for ${account.accountNumber}`,
          idempotencyKey: `SAV-DEP-${payload.transactionRef}`,
          lines: journalLines,
        },
        tx
      );
      journalEntryId = journal.id;
    }

    const transaction = await tx.savingsTransaction.create({
      data: {
        organizationId: payload.organizationId,
        accountId: payload.accountId,
        type: "DEPOSIT",
        amount: depositAmount.toFixed(4),
        balanceAfter: balanceAfter.toFixed(4),
        businessDate,
        cashAccountId: cashAccountIdToRecord,
        journalEntryId,
        transactionRef: payload.transactionRef,
        note: payload.note ?? null,
        status: "POSTED",
      },
      include: {
        account: true,
        cashAccount: true,
      },
    });

    await tx.savingsAccount.update({
      where: { id: payload.accountId },
      data: { balance: balanceAfter.toFixed(4) },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action: "savings.deposit.posted",
        entityType: "SavingsTransaction",
        entityId: transaction.id,
        metadata: {
          accountId: payload.accountId,
          amount: depositAmount.toFixed(4),
          balanceAfter: balanceAfter.toFixed(4),
          transactionRef: payload.transactionRef,
          journalEntryId,
        },
      },
      tx
    );

    return transaction;
  });
}
/**
 * Withdraws funds from an active savings account after validating balance and minimum thresholds.
 * Atomically posts balanced General Ledger entries (Debit Savings Liability, Credit Cash).
 */
export async function withdrawFromSavingsAccount(
  caller: AuthenticatedUser,
  input: z.input<typeof withdrawalSchema>
) {
  requireOrganizationScope(caller, input.organizationId);
  if (input.requireApproval) {
    requireAnyPermission(
      caller,
      "savings.withdrawal.create",
      "savings.withdrawal.approve",
      "savings.account.manage"
    );
  } else {
    requirePermission(caller, "savings.withdrawal.approve");
  }

  const parsed = withdrawalSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid withdrawal request");
  }

  const payload = parsed.data;
  const businessDate = payload.businessDate || getTodayBusinessDate();

  return prisma.$transaction(async (tx) => {
    // Acquire row-level pessimistic lock for update
    const [lockedAccount] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; balance: string; minBalance: string | null; status: string }>
    >`SELECT id, organizationId, balance, minBalance, status FROM savings_accounts WHERE id = ${payload.accountId} FOR UPDATE`;

    if (!lockedAccount || lockedAccount.organizationId !== payload.organizationId) {
      throw new NotFoundError("SavingsAccount", payload.accountId);
    }

    if (lockedAccount.status !== "ACTIVE") {
      throw new ForbiddenError("Only active savings accounts can be withdrawn from");
    }

    const duplicateRef = await tx.savingsTransaction.findFirst({
      where: { organizationId: payload.organizationId, transactionRef: payload.transactionRef },
    });

    if (duplicateRef) {
      throw new ValidationError("Duplicate transaction reference is not allowed");
    }

    const withdrawalAmount = new Decimal(payload.amount);
    const currentBalance = new Decimal(lockedAccount.balance);
    const minBalance = new Decimal(lockedAccount.minBalance || 0);

    if (withdrawalAmount.gt(currentBalance.minus(minBalance))) {
      throw new ValidationError("Withdrawal amount exceeds available savings balance");
    }

    if (payload.requireApproval) {
      const pendingTx = await tx.savingsTransaction.create({
        data: {
          organizationId: payload.organizationId,
          accountId: payload.accountId,
          type: "WITHDRAWAL",
          amount: withdrawalAmount.toFixed(4),
          balanceAfter: currentBalance.toFixed(4),
          businessDate,
          cashAccountId: payload.cashAccountId ?? null,
          journalEntryId: null,
          transactionRef: payload.transactionRef,
          note: payload.note ?? null,
          status: "PENDING_APPROVAL",
        },
        include: {
          account: true,
          cashAccount: true,
        },
      });

      await tx.approvalHistory.create({
        data: {
          organizationId: payload.organizationId,
          entityType: "SAVINGS_TRANSACTION",
          entityId: pendingTx.id,
          action: "SUBMIT",
          statusBefore: null,
          statusAfter: "PENDING_APPROVAL",
          makerId: caller.userId,
          comments: payload.note || `Savings withdrawal of ₹${withdrawalAmount.toFixed(2)} submitted for approval`,
        },
      });

      await recordAuditEvent(
        {
          organizationId: payload.organizationId,
          actorId: caller.userId,
          action: "savings.withdrawal.submitted",
          entityType: "SavingsTransaction",
          entityId: pendingTx.id,
          metadata: {
            accountId: payload.accountId,
            amount: withdrawalAmount.toFixed(4),
            transactionRef: payload.transactionRef,
            businessDate,
          },
        },
        tx
      );

      return pendingTx;
    }

    const balanceAfter = currentBalance.minus(withdrawalAmount);

    const account = await tx.savingsAccount.findUnique({
      where: { id: payload.accountId },
      include: { customer: true },
    });

    if (!account) {
      throw new NotFoundError("SavingsAccount", payload.accountId);
    }

    let journalEntryId: string | null = null;
    let cashAccountIdToRecord: string | null = null;

    let cashAccount = null;
    if (payload.cashAccountId) {
      cashAccount = await tx.cashAccount.findUnique({ where: { id: payload.cashAccountId } });
      if (!cashAccount || cashAccount.organizationId !== payload.organizationId) {
        throw new NotFoundError("CashAccount", payload.cashAccountId);
      }
    } else {
      cashAccount =
        (await tx.cashAccount.findFirst({
          where: { organizationId: payload.organizationId, isActive: true, accountType: "CASH" },
          orderBy: { createdAt: "asc" },
        })) ||
        (await tx.cashAccount.findFirst({
          where: { organizationId: payload.organizationId, isActive: true },
          orderBy: { createdAt: "asc" },
        }));
    }

    if (!cashAccount) {
      throw new NotFoundError("CashAccount", "primary cash account");
    }

    cashAccountIdToRecord = cashAccount.id;

    const savingsCoa = await tx.chartOfAccount.findUnique({
      where: { organizationId_code: { organizationId: payload.organizationId, code: "2001" } },
    });

    if (!savingsCoa) {
      throw new NotFoundError("ChartOfAccount", "2001 (Member Savings Deposit Liability)");
    }

    {
      const journalLines: JournalLineInput[] = [
        {
          accountId: savingsCoa.id,
          debit: withdrawalAmount,
          credit: 0,
          narration: `Member savings withdrawal (${payload.transactionRef}) - ${account.accountNumber}`,
        },
        {
          accountId: cashAccount.chartOfAccountId,
          cashAccountId: cashAccount.id,
          debit: 0,
          credit: withdrawalAmount,
          narration: `Cash payout for savings withdrawal to ${account.customer.fullName} (${account.accountNumber})`,
        },
      ];

      const journal = await postJournalEntry(
        caller,
        {
          organizationId: payload.organizationId,
          businessDate,
          sourceModule: "SAVINGS",
          sourceType: "SAVINGS_WITHDRAWAL",
          sourceId: account.id,
          description: `Savings withdrawal ${payload.transactionRef} for ${account.accountNumber}`,
          idempotencyKey: `SAV-WD-${payload.transactionRef}`,
          lines: journalLines,
        },
        tx
      );
      journalEntryId = journal.id;
    }

    const transaction = await tx.savingsTransaction.create({
      data: {
        organizationId: payload.organizationId,
        accountId: payload.accountId,
        type: "WITHDRAWAL",
        amount: withdrawalAmount.toFixed(4),
        balanceAfter: balanceAfter.toFixed(4),
        businessDate,
        cashAccountId: cashAccountIdToRecord,
        journalEntryId,
        transactionRef: payload.transactionRef,
        note: payload.note ?? null,
        status: "POSTED",
      },
      include: {
        account: true,
        cashAccount: true,
      },
    });

    await tx.savingsAccount.update({
      where: { id: payload.accountId },
      data: { balance: balanceAfter.toFixed(4) },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action: "savings.withdrawal.posted",
        entityType: "SavingsTransaction",
        entityId: transaction.id,
        metadata: {
          accountId: payload.accountId,
          amount: withdrawalAmount.toFixed(4),
          balanceAfter: balanceAfter.toFixed(4),
          transactionRef: payload.transactionRef,
          journalEntryId,
        },
      },
      tx
    );

    return transaction;
  });
}

async function resolvePrimaryCashAccount(
  tx: Prisma.TransactionClient,
  organizationId: string,
  cashAccountId?: string | null
) {
  let cashAccount = null;
  if (cashAccountId) {
    cashAccount = await tx.cashAccount.findUnique({ where: { id: cashAccountId } });
    if (!cashAccount || cashAccount.organizationId !== organizationId) {
      throw new NotFoundError("CashAccount", cashAccountId);
    }
  } else {
    cashAccount =
      (await tx.cashAccount.findFirst({
        where: { organizationId, isActive: true, accountType: "CASH" },
        orderBy: { createdAt: "asc" },
      })) ||
      (await tx.cashAccount.findFirst({
        where: { organizationId, isActive: true },
        orderBy: { createdAt: "asc" },
      }));
  }

  if (!cashAccount) {
    throw new NotFoundError("CashAccount", "primary cash account");
  }
  return cashAccount;
}

/**
 * Checker approves a pending savings account opening.
 * Activates the account and atomically posts any pending initial deposit to the General Ledger.
 */
export async function approveSavingsAccount(
  caller: AuthenticatedUser,
  input: z.input<typeof approveSavingsAccountSchema>
) {
  requireOrganizationScope(caller, input.organizationId);
  requireAnyPermission(
    caller,
    "savings.transaction.verify",
    "savings.withdrawal.approve",
    "savings.account.manage"
  );

  const parsed = approveSavingsAccountSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid account approval request");
  }
  const payload = parsed.data;

  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; status: string }>
    >`SELECT id, organizationId, status FROM savings_accounts WHERE id = ${payload.accountId} FOR UPDATE`;

    if (!locked || locked.organizationId !== payload.organizationId) {
      throw new NotFoundError("SavingsAccount", payload.accountId);
    }
    if (locked.status !== "PENDING_APPROVAL") {
      throw new ValidationError("Only pending savings accounts can be approved");
    }

    const submitHistory = await tx.approvalHistory.findFirst({
      where: {
        organizationId: payload.organizationId,
        entityType: "SAVINGS_ACCOUNT",
        entityId: payload.accountId,
        action: "SUBMIT",
      },
      orderBy: { createdAt: "desc" },
    });

    if (
      submitHistory?.makerId &&
      submitHistory.makerId === caller.userId &&
      !caller.isOrgAdmin &&
      !caller.isSuperAdmin
    ) {
      throw new ForbiddenError(
        "Makers cannot approve savings accounts they submitted under separation-of-duties policy"
      );
    }

    const account = await tx.savingsAccount.findUnique({
      where: { id: payload.accountId },
      include: { customer: true, documents: true },
    });
    if (!account) {
      throw new NotFoundError("SavingsAccount", payload.accountId);
    }

    const pendingInitDeposit = await tx.savingsTransaction.findFirst({
      where: {
        organizationId: payload.organizationId,
        accountId: account.id,
        type: "DEPOSIT",
        status: "PENDING_APPROVAL",
      },
      orderBy: { createdAt: "asc" },
    });

    let finalBalance = new Decimal(account.balance || "0");

    if (pendingInitDeposit) {
      const initAmount = new Decimal(pendingInitDeposit.amount);
      if (initAmount.gt(0)) {
        const cashAccount = await resolvePrimaryCashAccount(
          tx,
          payload.organizationId,
          pendingInitDeposit.cashAccountId
        );
        const savingsCoa = await tx.chartOfAccount.findUnique({
          where: { organizationId_code: { organizationId: payload.organizationId, code: "2001" } },
        });
        if (!savingsCoa) {
          throw new NotFoundError("ChartOfAccount", "2001 (Member Savings Deposit Liability)");
        }

        const journal = await postJournalEntry(
          caller,
          {
            organizationId: payload.organizationId,
            businessDate: pendingInitDeposit.businessDate || getTodayBusinessDate(),
            sourceModule: "SAVINGS",
            sourceType: "SAVINGS_DEPOSIT",
            sourceId: account.id,
            description: `Initial savings deposit (${pendingInitDeposit.transactionRef}) for ${account.accountNumber}`,
            idempotencyKey: `SAV-INIT-${account.id}`,
            lines: [
              {
                accountId: cashAccount.chartOfAccountId,
                cashAccountId: cashAccount.id,
                debit: initAmount,
                credit: 0,
                narration: `Initial savings deposit (${pendingInitDeposit.transactionRef}) - ${account.accountNumber}`,
              },
              {
                accountId: savingsCoa.id,
                debit: 0,
                credit: initAmount,
                narration: `Savings liability credit for ${account.customer.fullName} (${account.accountNumber})`,
              },
            ],
          },
          tx
        );

        finalBalance = finalBalance.plus(initAmount);

        await tx.savingsTransaction.update({
          where: { id: pendingInitDeposit.id },
          data: {
            status: "POSTED",
            balanceAfter: finalBalance.toFixed(4),
            cashAccountId: cashAccount.id,
            journalEntryId: journal.id,
            note: "Initial deposit on account opening",
          },
        });
      }
    }

    const updatedAccount = await tx.savingsAccount.update({
      where: { id: account.id },
      data: {
        status: "ACTIVE",
        balance: finalBalance.toFixed(4),
      },
      include: { customer: true, documents: true },
    });

    await tx.approvalHistory.create({
      data: {
        organizationId: payload.organizationId,
        entityType: "SAVINGS_ACCOUNT",
        entityId: account.id,
        action: "APPROVE",
        statusBefore: "PENDING_APPROVAL",
        statusAfter: "ACTIVE",
        makerId: submitHistory?.makerId ?? null,
        checkerId: caller.userId,
        comments: payload.reason || "Savings account approved and activated",
      },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action: "savings.account.approved",
        entityType: "SavingsAccount",
        entityId: account.id,
        metadata: {
          accountNumber: account.accountNumber,
          customerId: account.customerId,
          balanceAfter: finalBalance.toFixed(4),
          reason: payload.reason || null,
        },
      },
      tx
    );

    return updatedAccount;
  });
}

/**
 * Checker rejects a pending savings account opening (and any pending initial deposit).
 */
export async function rejectSavingsAccount(
  caller: AuthenticatedUser,
  input: z.input<typeof rejectSavingsAccountSchema>
) {
  requireOrganizationScope(caller, input.organizationId);
  requireAnyPermission(
    caller,
    "savings.transaction.verify",
    "savings.withdrawal.approve",
    "savings.account.manage"
  );

  const parsed = rejectSavingsAccountSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid rejection request");
  }
  const payload = parsed.data;

  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; status: string }>
    >`SELECT id, organizationId, status FROM savings_accounts WHERE id = ${payload.accountId} FOR UPDATE`;

    if (!locked || locked.organizationId !== payload.organizationId) {
      throw new NotFoundError("SavingsAccount", payload.accountId);
    }
    if (locked.status !== "PENDING_APPROVAL") {
      throw new ValidationError("Only pending savings accounts can be rejected");
    }

    const submitHistory = await tx.approvalHistory.findFirst({
      where: {
        organizationId: payload.organizationId,
        entityType: "SAVINGS_ACCOUNT",
        entityId: payload.accountId,
        action: "SUBMIT",
      },
      orderBy: { createdAt: "desc" },
    });

    if (
      submitHistory?.makerId &&
      submitHistory.makerId === caller.userId &&
      !caller.isOrgAdmin &&
      !caller.isSuperAdmin
    ) {
      throw new ForbiddenError(
        "Makers cannot reject savings accounts they submitted under separation-of-duties policy"
      );
    }

    await tx.savingsTransaction.updateMany({
      where: {
        organizationId: payload.organizationId,
        accountId: payload.accountId,
        status: "PENDING_APPROVAL",
      },
      data: {
        status: "REJECTED",
        note: `Rejected: ${payload.reason}`,
      },
    });

    const updatedAccount = await tx.savingsAccount.update({
      where: { id: payload.accountId },
      data: { status: "REJECTED" },
      include: { customer: true, documents: true },
    });

    await tx.approvalHistory.create({
      data: {
        organizationId: payload.organizationId,
        entityType: "SAVINGS_ACCOUNT",
        entityId: payload.accountId,
        action: "REJECT",
        statusBefore: "PENDING_APPROVAL",
        statusAfter: "REJECTED",
        makerId: submitHistory?.makerId ?? null,
        checkerId: caller.userId,
        comments: payload.reason,
      },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action: "savings.account.rejected",
        entityType: "SavingsAccount",
        entityId: payload.accountId,
        metadata: { reason: payload.reason },
      },
      tx
    );

    return updatedAccount;
  });
}

/**
 * Checker approves a pending savings deposit or withdrawal and atomically posts it to the General Ledger.
 */
export async function approveSavingsTransaction(
  caller: AuthenticatedUser,
  input: z.input<typeof approveSavingsTransactionSchema>
) {
  requireOrganizationScope(caller, input.organizationId);

  const parsed = approveSavingsTransactionSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid transaction approval request");
  }
  const payload = parsed.data;

  return prisma.$transaction(async (tx) => {
    const [lockedTx] = await tx.$queryRaw<
      Array<{
        id: string;
        organizationId: string;
        accountId: string;
        type: string;
        amount: string;
        status: string;
        transactionRef: string;
        businessDate: string;
        cashAccountId: string | null;
      }>
    >`SELECT id, organizationId, accountId, type, amount, status, transactionRef, businessDate, cashAccountId FROM savings_transactions WHERE id = ${payload.transactionId} FOR UPDATE`;

    if (!lockedTx || lockedTx.organizationId !== payload.organizationId) {
      throw new NotFoundError("SavingsTransaction", payload.transactionId);
    }
    if (lockedTx.status !== "PENDING_APPROVAL") {
      throw new ValidationError("Only pending savings transactions can be approved");
    }

    if (lockedTx.type === "WITHDRAWAL") {
      requirePermission(caller, "savings.withdrawal.approve");
    } else {
      requireAnyPermission(caller, "savings.transaction.verify", "savings.account.manage");
    }

    const submitHistory = await tx.approvalHistory.findFirst({
      where: {
        organizationId: payload.organizationId,
        entityType: "SAVINGS_TRANSACTION",
        entityId: lockedTx.id,
        action: "SUBMIT",
      },
      orderBy: { createdAt: "desc" },
    });

    if (
      submitHistory?.makerId &&
      submitHistory.makerId === caller.userId &&
      !caller.isOrgAdmin &&
      !caller.isSuperAdmin
    ) {
      throw new ForbiddenError(
        "Makers cannot approve their own savings transactions under separation-of-duties policy"
      );
    }

    const [lockedAccount] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; balance: string; minBalance: string | null; status: string }>
    >`SELECT id, organizationId, balance, minBalance, status FROM savings_accounts WHERE id = ${lockedTx.accountId} FOR UPDATE`;

    if (!lockedAccount || lockedAccount.organizationId !== payload.organizationId) {
      throw new NotFoundError("SavingsAccount", lockedTx.accountId);
    }
    if (lockedAccount.status !== "ACTIVE") {
      throw new ValidationError("Savings account must be ACTIVE to approve transactions");
    }

    const account = await tx.savingsAccount.findUnique({
      where: { id: lockedTx.accountId },
      include: { customer: true },
    });
    if (!account) {
      throw new NotFoundError("SavingsAccount", lockedTx.accountId);
    }

    const amount = new Decimal(lockedTx.amount);
    const currentBalance = new Decimal(lockedAccount.balance);
    const minBalance = new Decimal(lockedAccount.minBalance || 0);

    let balanceAfter: Decimal;
    if (lockedTx.type === "DEPOSIT") {
      balanceAfter = currentBalance.plus(amount);
    } else if (lockedTx.type === "WITHDRAWAL") {
      if (amount.gt(currentBalance.minus(minBalance))) {
        throw new ValidationError("Withdrawal amount exceeds available savings balance");
      }
      balanceAfter = currentBalance.minus(amount);
    } else {
      throw new ValidationError(`Unsupported pending savings transaction type: ${lockedTx.type}`);
    }

    const cashAccount = await resolvePrimaryCashAccount(
      tx,
      payload.organizationId,
      lockedTx.cashAccountId
    );
    const savingsCoa = await tx.chartOfAccount.findUnique({
      where: { organizationId_code: { organizationId: payload.organizationId, code: "2001" } },
    });
    if (!savingsCoa) {
      throw new NotFoundError("ChartOfAccount", "2001 (Member Savings Deposit Liability)");
    }

    const isDeposit = lockedTx.type === "DEPOSIT";
    const journalLines: JournalLineInput[] = isDeposit
      ? [
          {
            accountId: cashAccount.chartOfAccountId,
            cashAccountId: cashAccount.id,
            debit: amount,
            credit: 0,
            narration: `Member savings deposit (${lockedTx.transactionRef}) - ${account.accountNumber}`,
          },
          {
            accountId: savingsCoa.id,
            debit: 0,
            credit: amount,
            narration: `Savings liability credit for ${account.customer.fullName} (${account.accountNumber})`,
          },
        ]
      : [
          {
            accountId: savingsCoa.id,
            debit: amount,
            credit: 0,
            narration: `Member savings withdrawal (${lockedTx.transactionRef}) - ${account.accountNumber}`,
          },
          {
            accountId: cashAccount.chartOfAccountId,
            cashAccountId: cashAccount.id,
            debit: 0,
            credit: amount,
            narration: `Cash payout for savings withdrawal to ${account.customer.fullName} (${account.accountNumber})`,
          },
        ];

    const journal = await postJournalEntry(
      caller,
      {
        organizationId: payload.organizationId,
        businessDate: lockedTx.businessDate || getTodayBusinessDate(),
        sourceModule: "SAVINGS",
        sourceType: isDeposit ? "SAVINGS_DEPOSIT" : "SAVINGS_WITHDRAWAL",
        sourceId: account.id,
        description: `${isDeposit ? "Savings deposit" : "Savings withdrawal"} ${lockedTx.transactionRef} for ${account.accountNumber}`,
        idempotencyKey: `${isDeposit ? "SAV-DEP" : "SAV-WD"}-${lockedTx.transactionRef}`,
        lines: journalLines,
      },
      tx
    );

    const updatedTx = await tx.savingsTransaction.update({
      where: { id: lockedTx.id },
      data: {
        status: "POSTED",
        balanceAfter: balanceAfter.toFixed(4),
        cashAccountId: cashAccount.id,
        journalEntryId: journal.id,
      },
      include: {
        account: { include: { customer: true } },
        cashAccount: true,
      },
    });

    await tx.savingsAccount.update({
      where: { id: account.id },
      data: { balance: balanceAfter.toFixed(4) },
    });

    await tx.approvalHistory.create({
      data: {
        organizationId: payload.organizationId,
        entityType: "SAVINGS_TRANSACTION",
        entityId: lockedTx.id,
        action: "APPROVE",
        statusBefore: "PENDING_APPROVAL",
        statusAfter: "POSTED",
        makerId: submitHistory?.makerId ?? null,
        checkerId: caller.userId,
        comments: payload.reason || `Savings ${lockedTx.type.toLowerCase()} approved and posted`,
      },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action: isDeposit ? "savings.deposit.approved" : "savings.withdrawal.approved",
        entityType: "SavingsTransaction",
        entityId: lockedTx.id,
        metadata: {
          accountId: account.id,
          amount: amount.toFixed(4),
          balanceAfter: balanceAfter.toFixed(4),
          transactionRef: lockedTx.transactionRef,
          journalEntryId: journal.id,
        },
      },
      tx
    );

    return updatedTx;
  });
}

/**
 * Checker rejects a pending savings deposit or withdrawal without touching balance or GL.
 */
export async function rejectSavingsTransaction(
  caller: AuthenticatedUser,
  input: z.input<typeof rejectSavingsTransactionSchema>
) {
  requireOrganizationScope(caller, input.organizationId);

  const parsed = rejectSavingsTransactionSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid rejection request");
  }
  const payload = parsed.data;

  return prisma.$transaction(async (tx) => {
    const [lockedTx] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; type: string; status: string }>
    >`SELECT id, organizationId, type, status FROM savings_transactions WHERE id = ${payload.transactionId} FOR UPDATE`;

    if (!lockedTx || lockedTx.organizationId !== payload.organizationId) {
      throw new NotFoundError("SavingsTransaction", payload.transactionId);
    }
    if (lockedTx.status !== "PENDING_APPROVAL") {
      throw new ValidationError("Only pending savings transactions can be rejected");
    }

    if (lockedTx.type === "WITHDRAWAL") {
      requirePermission(caller, "savings.withdrawal.approve");
    } else {
      requireAnyPermission(caller, "savings.transaction.verify", "savings.account.manage");
    }

    const submitHistory = await tx.approvalHistory.findFirst({
      where: {
        organizationId: payload.organizationId,
        entityType: "SAVINGS_TRANSACTION",
        entityId: lockedTx.id,
        action: "SUBMIT",
      },
      orderBy: { createdAt: "desc" },
    });

    if (
      submitHistory?.makerId &&
      submitHistory.makerId === caller.userId &&
      !caller.isOrgAdmin &&
      !caller.isSuperAdmin
    ) {
      throw new ForbiddenError(
        "Makers cannot reject their own savings transactions under separation-of-duties policy"
      );
    }

    const updatedTx = await tx.savingsTransaction.update({
      where: { id: lockedTx.id },
      data: {
        status: "REJECTED",
        note: `Rejected: ${payload.reason}`,
      },
      include: {
        account: { include: { customer: true } },
      },
    });

    await tx.approvalHistory.create({
      data: {
        organizationId: payload.organizationId,
        entityType: "SAVINGS_TRANSACTION",
        entityId: lockedTx.id,
        action: "REJECT",
        statusBefore: "PENDING_APPROVAL",
        statusAfter: "REJECTED",
        makerId: submitHistory?.makerId ?? null,
        checkerId: caller.userId,
        comments: payload.reason,
      },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action:
          lockedTx.type === "DEPOSIT" ? "savings.deposit.rejected" : "savings.withdrawal.rejected",
        entityType: "SavingsTransaction",
        entityId: lockedTx.id,
        metadata: { reason: payload.reason },
      },
      tx
    );

    return updatedTx;
  });
}

/**
 * Fetches pending savings account openings and pending deposit/withdrawal requests
 * enriched with maker identity from ApprovalHistory.
 */
export async function getPendingSavingsApprovals(caller: AuthenticatedUser) {
  requireAnyPermission(
    caller,
    "savings.account.view",
    "savings.account.manage",
    "savings.transaction.verify",
    "savings.withdrawal.approve"
  );

  const [pendingAccounts, pendingTransactions] = await Promise.all([
    prisma.savingsAccount.findMany({
      where: {
        organizationId: caller.organizationId,
        status: "PENDING_APPROVAL",
      },
      include: {
        customer: true,
        documents: true,
        transactions: {
          where: { status: "PENDING_APPROVAL" },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.savingsTransaction.findMany({
      where: {
        organizationId: caller.organizationId,
        status: "PENDING_APPROVAL",
        account: {
          status: "ACTIVE",
        },
      },
      include: {
        account: {
          include: {
            customer: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const accountIds = pendingAccounts.map((a) => a.id);
  const txIds = pendingTransactions.map((t) => t.id);

  const [accHistories, txHistories] = await Promise.all([
    accountIds.length > 0
      ? prisma.approvalHistory.findMany({
          where: {
            organizationId: caller.organizationId,
            entityType: "SAVINGS_ACCOUNT",
            entityId: { in: accountIds },
            action: "SUBMIT",
          },
          include: { maker: { select: { id: true, fullName: true, username: true } } },
          orderBy: { createdAt: "desc" },
        })
      : [],
    txIds.length > 0
      ? prisma.approvalHistory.findMany({
          where: {
            organizationId: caller.organizationId,
            entityType: "SAVINGS_TRANSACTION",
            entityId: { in: txIds },
            action: "SUBMIT",
          },
          include: { maker: { select: { id: true, fullName: true, username: true } } },
          orderBy: { createdAt: "desc" },
        })
      : [],
  ]);

  const accMakerMap = new Map(accHistories.map((h) => [h.entityId, h]));
  const txMakerMap = new Map(txHistories.map((h) => [h.entityId, h]));

  return {
    pendingAccounts: pendingAccounts.map((acc) => {
      const h = accMakerMap.get(acc.id);
      return {
        ...acc,
        makerId: h?.makerId ?? null,
        makerName: h?.maker?.fullName || h?.maker?.username || "Staff",
        initialDepositAmount: acc.transactions[0]?.amount ?? null,
      };
    }),
    pendingTransactions: pendingTransactions.map((tx) => {
      const h = txMakerMap.get(tx.id);
      return {
        ...tx,
        makerId: h?.makerId ?? null,
        makerName: h?.maker?.fullName || h?.maker?.username || "Staff",
      };
    }),
  };
}

/**
 * Reverses a posted savings deposit or withdrawal with linked compensating General Ledger entries.
 */
export async function reverseSavingsTransaction(
  caller: AuthenticatedUser,
  input: z.input<typeof reverseTransactionSchema>
) {
  requireOrganizationScope(caller, input.organizationId);
  requirePermission(caller, "savings.withdrawal.approve");

  const parsed = reverseTransactionSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid reversal payload");
  }

  const payload = parsed.data;
  const businessDate = payload.businessDate || getTodayBusinessDate();

  return prisma.$transaction(async (tx) => {
    const transaction = await tx.savingsTransaction.findUnique({
      where: { id: payload.transactionId },
      include: { account: true },
    });

    if (!transaction || transaction.organizationId !== payload.organizationId) {
      throw new NotFoundError("SavingsTransaction", payload.transactionId);
    }

    if (transaction.isReversed || transaction.status === "REVERSED") {
      throw new ValidationError("Savings transaction has already been reversed");
    }

    // Acquire row-level pessimistic lock for update
    const [lockedAccount] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; balance: string; minBalance: string | null; status: string }>
    >`SELECT id, organizationId, balance, minBalance, status FROM savings_accounts WHERE id = ${transaction.accountId} FOR UPDATE`;

    if (!lockedAccount) {
      throw new NotFoundError("SavingsAccount", transaction.accountId);
    }

    const txAmount = new Decimal(transaction.amount);
    const currentBalance = new Decimal(lockedAccount.balance);

    // If reversing a deposit, verify the balance will not become negative
    if (transaction.type === "DEPOSIT") {
      if (currentBalance.minus(txAmount).isNegative()) {
        throw new ValidationError("Cannot reverse deposit: account has insufficient balance to absorb reversal");
      }
    }

    const newBalance = transaction.type === "DEPOSIT"
      ? currentBalance.minus(txAmount)
      : currentBalance.plus(txAmount);

    let reversalJournalId: string | null = null;

    if (transaction.journalEntryId) {
      const reversalJournal = await reverseJournalEntry(
        caller,
        {
          organizationId: payload.organizationId,
          journalEntryId: transaction.journalEntryId,
          reversalReason: `Reversing savings ${transaction.type.toLowerCase()} ${transaction.transactionRef}: ${payload.reversalReason}`,
          businessDate,
          idempotencyKey: `REV-SAV-${transaction.id}`,
        },
        tx
      );
      reversalJournalId = reversalJournal.id;
    }

    const updatedTransaction = await tx.savingsTransaction.update({
      where: { id: transaction.id },
      data: {
        status: "REVERSED",
        isReversed: true,
        reversedAt: new Date(),
        reversedById: caller.userId,
        reversalReason: payload.reversalReason,
        reversalJournalEntryId: reversalJournalId,
      },
    });

    await tx.savingsAccount.update({
      where: { id: transaction.accountId },
      data: { balance: newBalance.toFixed(4) },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action: "savings.transaction.reversed",
        entityType: "SavingsTransaction",
        entityId: transaction.id,
        metadata: {
          accountId: transaction.accountId,
          reversedAmount: transaction.amount,
          balanceAfterReversal: newBalance.toFixed(4),
          reversalReason: payload.reversalReason,
          reversalJournalId,
        },
      },
      tx
    );

    return updatedTransaction;
  });
}

/**
 * Calculates and posts periodic interest to an active savings account.
 * Guaranteed idempotent per account and accrual period (e.g. "2026-10").
 */
export async function postSavingsInterest(
  caller: AuthenticatedUser,
  input: z.input<typeof postInterestSchema>
) {
  requireOrganizationScope(caller, input.organizationId);
  requirePermission(caller, "deposit.interest.post");

  const parsed = postInterestSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid savings interest payload");
  }

  const payload = parsed.data;
  const calculationDate = payload.calculationDate || getTodayBusinessDate();
  const accrualKey = `${payload.organizationId}:SAVINGS:${payload.accountId}:${payload.accrualPeriod}`;

  return prisma.$transaction(async (tx) => {
    const existingPosting = await tx.depositInterestPosting.findUnique({
      where: { accrualKey },
    });
    if (existingPosting) {
      throw new ValidationError(`Interest for savings account has already been posted for period ${payload.accrualPeriod}`);
    }

    // Acquire row-level pessimistic lock for update
    const [lockedAccount] = await tx.$queryRaw<
      Array<{ id: string; organizationId: string; balance: string; interestRate: string | null; status: string }>
    >`SELECT id, organizationId, balance, interestRate, status FROM savings_accounts WHERE id = ${payload.accountId} FOR UPDATE`;

    if (!lockedAccount || lockedAccount.organizationId !== payload.organizationId) {
      throw new NotFoundError("SavingsAccount", payload.accountId);
    }

    const currentBalance = new Decimal(lockedAccount.balance);
    const annualRate = new Decimal(lockedAccount.interestRate || "3.5000");

    if (currentBalance.lte(0) || annualRate.lte(0)) {
      throw new ValidationError("Account balance or interest rate is zero; no interest to post");
    }

    // Interest = Principal * (Rate / 100) * (Days / 365)
    const daysDecimal = new Decimal(payload.daysCount);
    const interestAmount = currentBalance
      .times(annualRate)
      .div(100)
      .times(daysDecimal)
      .div(365)
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    if (interestAmount.lte(0)) {
      throw new ValidationError("Calculated interest amount is less than 0.0001");
    }

    const balanceAfter = currentBalance.plus(interestAmount);

    const account = await tx.savingsAccount.findUnique({
      where: { id: payload.accountId },
      include: { customer: true },
    });
    if (!account) {
      throw new NotFoundError("SavingsAccount", payload.accountId);
    }

    let journalEntryId: string | null = null;

    // Lookup 5004 Interest Expense on Member Deposits & 2001 Member Savings Liability
    const [intExpCoa, savingsCoa] = await Promise.all([
      tx.chartOfAccount.findUnique({
        where: { organizationId_code: { organizationId: payload.organizationId, code: "5004" } },
      }),
      tx.chartOfAccount.findUnique({
        where: { organizationId_code: { organizationId: payload.organizationId, code: "2001" } },
      }),
    ]);

    if (intExpCoa && savingsCoa) {
      const journalLines: JournalLineInput[] = [
        {
          accountId: intExpCoa.id,
          debit: interestAmount,
          credit: 0,
          narration: `Periodic savings interest expense (${payload.accrualPeriod}) for ${account.accountNumber}`,
        },
        {
          accountId: savingsCoa.id,
          debit: 0,
          credit: interestAmount,
          narration: `Savings interest credit for ${account.customer.fullName} (${account.accountNumber})`,
        },
      ];

      const journal = await postJournalEntry(
        caller,
        {
          organizationId: payload.organizationId,
          businessDate: calculationDate,
          sourceModule: "SAVINGS",
          sourceType: "INTEREST_POSTING",
          sourceId: account.id,
          description: `Savings interest for ${account.accountNumber} (${payload.accrualPeriod})`,
          idempotencyKey: `SAV-INT-${accrualKey}`,
          lines: journalLines,
        },
        tx
      );
      journalEntryId = journal.id;
    }

    const posting = await tx.depositInterestPosting.create({
      data: {
        organizationId: payload.organizationId,
        savingsAccountId: account.id,
        accountType: "SAVINGS",
        accrualPeriod: payload.accrualPeriod,
        accrualKey,
        calculationDate,
        rateApplied: annualRate.toFixed(4),
        interestAmount: interestAmount.toFixed(4),
        balanceBasis: currentBalance.toFixed(4),
        journalEntryId,
        status: "POSTED",
      },
    });

    const txRef = `INT-${payload.accrualPeriod.replace("-", "")}-${Date.now().toString().slice(-4)}`;
    await tx.savingsTransaction.create({
      data: {
        organizationId: payload.organizationId,
        accountId: account.id,
        type: "INTEREST",
        amount: interestAmount.toFixed(4),
        balanceAfter: balanceAfter.toFixed(4),
        businessDate: calculationDate,
        journalEntryId,
        transactionRef: txRef,
        note: `Periodic interest credit for period ${payload.accrualPeriod}`,
        status: "POSTED",
      },
    });

    await tx.savingsAccount.update({
      where: { id: account.id },
      data: { balance: balanceAfter.toFixed(4) },
    });

    await recordAuditEvent(
      {
        organizationId: payload.organizationId,
        actorId: caller.userId,
        action: "savings.interest.posted",
        entityType: "DepositInterestPosting",
        entityId: posting.id,
        metadata: {
          accountId: account.id,
          accrualPeriod: payload.accrualPeriod,
          interestAmount: interestAmount.toFixed(4),
          balanceAfter: balanceAfter.toFixed(4),
          journalEntryId,
        },
      },
      tx
    );

    return posting;
  });
}

/**
 * Retrieves savings accounts with pagination and filters.
 */
export async function getSavingsAccounts(
  caller: AuthenticatedUser,
  options: {
    status?: string;
    customerId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  } = {}
) {
  requireAnyPermission(caller, "savings.account.manage", "savings.account.view");

  const where: Record<string, unknown> = {
    organizationId: caller.organizationId,
  };

  if (options.status && options.status !== "ALL") {
    where.status = options.status;
  }

  if (options.customerId) {
    where.customerId = options.customerId;
  }

  if (options.search) {
    where.OR = [
      { accountNumber: { contains: options.search } },
      { customer: { fullName: { contains: options.search } } },
      { customer: { customerCode: { contains: options.search } } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.savingsAccount.findMany({
      where,
      include: {
        customer: true,
        documents: true,
        _count: { select: { transactions: true } },
      },
      orderBy: { createdAt: "desc" },
      take: options.limit ?? 50,
      skip: options.offset ?? 0,
    }),
    prisma.savingsAccount.count({ where }),
  ]);

  return { items, total };
}

/**
 * Retrieves savings account details including its transaction history.
 */
export async function getSavingsAccountById(caller: AuthenticatedUser, accountId: string) {
  requireAnyPermission(caller, "savings.account.manage", "savings.account.view");

  const account = await prisma.savingsAccount.findUnique({
    where: { id: accountId },
    include: {
      customer: true,
      documents: true,
      transactions: {
        include: { cashAccount: true },
        orderBy: { createdAt: "desc" },
      },
      interestPostings: {
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!account || account.organizationId !== caller.organizationId) {
    throw new NotFoundError("SavingsAccount", accountId);
  }

  return account;
}

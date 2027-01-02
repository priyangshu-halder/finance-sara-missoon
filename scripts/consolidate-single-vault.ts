import Decimal from "decimal.js";
import { prisma } from "@/lib/db/prisma";
import { postJournalEntry } from "@/modules/accounting/posting-service";
import { getTodayBusinessDate } from "@/lib/dates/dates";
import type { AuthenticatedUser } from "@/lib/permissions/types";

/**
 * Option 1 Single-Vault Consolidation Script:
 * - Posts a one-time balanced INTERNAL_TRANSFER journal entry from any active non-CASH account
 *   (e.g., 1002 BANK-HDFC-01) into the primary CASH vault (e.g., 1001 CASH-VAULT-01).
 * - Soft-deactivates the non-CASH row in `cash_accounts` (`isActive: false`).
 * - Leaves `chart_of_accounts` active at 0.00 so historical reversals remain possible.
 * - Never deletes accounts or modifies historical journal entries.
 *
 * Usage:
 *   npx tsx scripts/consolidate-single-vault.ts --dry-run
 *   npx tsx scripts/consolidate-single-vault.ts --apply
 */
async function main() {
  const apply = process.argv.includes("--apply");
  const businessDate = getTodayBusinessDate();
  console.log(`Single-vault consolidation mode: ${apply ? "APPLY" : "DRY-RUN"} (date=${businessDate})`);

  const orgs = await prisma.organization.findMany({
    select: { id: true, code: true, name: true },
  });

  for (const org of orgs) {
    // 1. Verify Trial Balance integrity before any posting
    const jeTotals = await prisma.journalEntry.aggregate({
      where: { organizationId: org.id, status: { in: ["POSTED", "REVERSED"] } },
      _sum: { totalDebit: true, totalCredit: true },
      _count: true,
    });
    const totalDr = new Decimal(jeTotals._sum.totalDebit?.toString() || "0");
    const totalCr = new Decimal(jeTotals._sum.totalCredit?.toString() || "0");
    if (!totalDr.equals(totalCr)) {
      throw new Error(
        `Refusing to consolidate org ${org.code}: journal entries are unbalanced (Dr=${totalDr.toFixed(4)}, Cr=${totalCr.toFixed(4)})`
      );
    }

    const activeCashAccounts = await prisma.cashAccount.findMany({
      where: { organizationId: org.id, isActive: true },
      include: { chartOfAccount: true },
      orderBy: { createdAt: "asc" },
    });

    const targetVault = activeCashAccounts.find((c) => c.accountType === "CASH");
    if (!targetVault) {
      console.log(`Org ${org.code}: no active CASH vault found, skipping.`);
      continue;
    }

    const secondaryAccounts = activeCashAccounts.filter((c) => c.id !== targetVault.id);
    if (secondaryAccounts.length === 0) {
      console.log(`Org ${org.code}: already consolidated to single vault ${targetVault.code} (${targetVault.chartOfAccount.code}).`);
      continue;
    }

    const actorRow = await prisma.user.findFirst({
      where: { organizationId: org.id, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      select: { id: true, username: true, email: true, fullName: true },
    });
    if (!actorRow) {
      throw new Error(`No active user found for organization ${org.code}`);
    }

    const caller: AuthenticatedUser = {
      userId: actorRow.id,
      organizationId: org.id,
      organizationCode: org.code,
      username: actorRow.username,
      email: actorRow.email,
      fullName: actorRow.fullName,
      status: "ACTIVE",
      roles: ["SUPER_ADMIN"],
      permissions: new Set(["*"]),
      scopes: [{ scopeType: "ORGANIZATION", branchId: null, branchCode: null }],
      isSuperAdmin: true,
      isOrgAdmin: true,
    };

    console.log(`\nOrg ${org.code} (${org.name}): target vault = ${targetVault.code} (${targetVault.chartOfAccount.code})`);

    for (const source of secondaryAccounts) {
      const agg = await prisma.journalLine.aggregate({
        where: {
          accountId: source.chartOfAccountId,
          journalEntry: {
            organizationId: org.id,
            status: { in: ["POSTED", "REVERSED"] },
          },
        },
        _sum: { debit: true, credit: true },
      });

      const dr = new Decimal(agg._sum.debit?.toString() || "0");
      const cr = new Decimal(agg._sum.credit?.toString() || "0");
      const balance = dr.minus(cr).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

      console.log(
        `  Secondary ${source.code} (${source.chartOfAccount.code} - ${source.name}): journal balance = ${balance.toFixed(4)}, stored balance = ${new Decimal(source.balance.toString()).toFixed(4)}`
      );

      if (!apply) {
        if (!balance.isZero()) {
          const dir = balance.gt(0)
            ? `Dr ${targetVault.chartOfAccount.code} / Cr ${source.chartOfAccount.code}`
            : `Dr ${source.chartOfAccount.code} / Cr ${targetVault.chartOfAccount.code}`;
          console.log(`    [DRY-RUN] Would post INTERNAL_TRANSFER for ${balance.abs().toFixed(4)} (${dir})`);
        }
        console.log(`    [DRY-RUN] Would set cash_accounts.isActive = false for ${source.code} (keeping CoA ${source.chartOfAccount.code} active at 0.00)`);
        continue;
      }

      await prisma.$transaction(async (tx) => {
        let journalEntryId: string | null = null;
        if (!balance.isZero()) {
          const absAmount = balance.abs();
          const lines = balance.gt(0)
            ? [
                {
                  accountId: targetVault.chartOfAccountId,
                  cashAccountId: targetVault.id,
                  debit: absAmount,
                  credit: new Decimal(0),
                  narration: `Single-vault consolidation from ${source.code} (${source.chartOfAccount.code}) to ${targetVault.code} (${targetVault.chartOfAccount.code})`,
                },
                {
                  accountId: source.chartOfAccountId,
                  cashAccountId: source.id,
                  debit: new Decimal(0),
                  credit: absAmount,
                  narration: `Close out balance of ${source.code} (${source.chartOfAccount.code}) into ${targetVault.code} (${targetVault.chartOfAccount.code})`,
                },
              ]
            : [
                {
                  accountId: source.chartOfAccountId,
                  cashAccountId: source.id,
                  debit: absAmount,
                  credit: new Decimal(0),
                  narration: `Clear negative balance of ${source.code} (${source.chartOfAccount.code}) from ${targetVault.code} (${targetVault.chartOfAccount.code})`,
                },
                {
                  accountId: targetVault.chartOfAccountId,
                  cashAccountId: targetVault.id,
                  debit: new Decimal(0),
                  credit: absAmount,
                  narration: `Single-vault consolidation offset for ${source.code} (${source.chartOfAccount.code})`,
                },
              ];

          const je = await postJournalEntry(
            caller,
            {
              organizationId: org.id,
              businessDate,
              sourceModule: "MANUAL",
              sourceType: "INTERNAL_TRANSFER",
              sourceId: source.id,
              description: `Single-vault consolidation: ${source.name} (${source.code}) -> ${targetVault.name} (${targetVault.code})`,
              idempotencyKey: `SINGLE-VAULT-CONSOLIDATION-${org.id}-${source.code}`,
              lines,
            },
            tx
          );
          journalEntryId = je.id;
        }

        await tx.cashAccount.update({
          where: { id: source.id },
          data: { isActive: false },
        });

        await tx.auditEvent.create({
          data: {
            organizationId: org.id,
            actorId: caller.userId,
            action: "accounting.vault.consolidated",
            entityType: "CashAccount",
            entityId: source.id,
            metadata: JSON.stringify({
              sourceCode: source.code,
              sourceCoaCode: source.chartOfAccount.code,
              targetCode: targetVault.code,
              targetCoaCode: targetVault.chartOfAccount.code,
              transferredAmount: balance.toFixed(4),
              journalEntryId,
              deactivatedCashAccount: true,
              keptCoaActiveForReversals: true,
            }),
          },
        });
      });

      console.log(`    [APPLIED] Consolidated ${source.code} into ${targetVault.code} and deactivated ${source.code}.`);
    }
  }
}

main()
  .catch((err) => {
    console.error("Consolidation failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

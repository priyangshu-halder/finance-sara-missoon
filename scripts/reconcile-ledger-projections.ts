import Decimal from "decimal.js";
import { prisma } from "@/lib/db/prisma";

/**
 * Reconciles cached balance projections on `chart_of_accounts` and `cash_accounts`
 * against the immutable double-entry `journal_lines` source of truth.
 *
 * Usage:
 *   npx tsx scripts/reconcile-ledger-projections.ts --dry-run
 *   npx tsx scripts/reconcile-ledger-projections.ts --apply
 */
async function main() {
  const apply = process.argv.includes("--apply");
  console.log(`Ledger projection reconciliation mode: ${apply ? "APPLY" : "DRY-RUN"}`);

  const orgs = await prisma.organization.findMany({
    select: { id: true, code: true, name: true },
  });

  for (const org of orgs) {
    // 1. Verify Trial Balance integrity before touching any projection
    const jeTotals = await prisma.journalEntry.aggregate({
      where: { organizationId: org.id, status: { in: ["POSTED", "REVERSED"] } },
      _sum: { totalDebit: true, totalCredit: true },
      _count: true,
    });
    const totalDr = new Decimal(jeTotals._sum.totalDebit?.toString() || "0");
    const totalCr = new Decimal(jeTotals._sum.totalCredit?.toString() || "0");

    if (!totalDr.equals(totalCr)) {
      throw new Error(
        `Refusing to reconcile org ${org.code}: journal entries are unbalanced (Dr=${totalDr.toFixed(4)}, Cr=${totalCr.toFixed(4)})`
      );
    }

    // 2. Compute exact expected balance for every ChartOfAccount from journal_lines
    const coas = await prisma.chartOfAccount.findMany({
      where: { organizationId: org.id },
      orderBy: { code: "asc" },
    });

    const grouped = await prisma.journalLine.groupBy({
      by: ["accountId"],
      where: {
        journalEntry: {
          organizationId: org.id,
          status: { in: ["POSTED", "REVERSED"] },
        },
      },
      _sum: { debit: true, credit: true },
    });

    const sumsByAccountId = new Map<string, { debit: Decimal; credit: Decimal }>();
    for (const row of grouped) {
      sumsByAccountId.set(row.accountId, {
        debit: new Decimal(row._sum.debit?.toString() || "0"),
        credit: new Decimal(row._sum.credit?.toString() || "0"),
      });
    }

    const coaChanges: Array<{
      id: string;
      code: string;
      name: string;
      before: string;
      after: string;
      drift: string;
    }> = [];

    const expectedByCoaId = new Map<string, Decimal>();

    for (const coa of coas) {
      const s = sumsByAccountId.get(coa.id) || {
        debit: new Decimal(0),
        credit: new Decimal(0),
      };
      const isDebitNormal = coa.accountType === "ASSET" || coa.accountType === "EXPENSE";
      const expected = (isDebitNormal ? s.debit.minus(s.credit) : s.credit.minus(s.debit))
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      const stored = new Decimal(coa.balance.toString()).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      expectedByCoaId.set(coa.id, expected);

      if (!stored.equals(expected)) {
        coaChanges.push({
          id: coa.id,
          code: coa.code,
          name: coa.name,
          before: stored.toFixed(4),
          after: expected.toFixed(4),
          drift: stored.minus(expected).toFixed(4),
        });
      }
    }

    // 3. Check CashAccount projections (must match mapped ChartOfAccount expected balance)
    const cashAccounts = await prisma.cashAccount.findMany({
      where: { organizationId: org.id },
      orderBy: { code: "asc" },
    });

    const cashChanges: Array<{
      id: string;
      code: string;
      name: string;
      before: string;
      after: string;
      drift: string;
    }> = [];

    for (const ca of cashAccounts) {
      const expected = expectedByCoaId.get(ca.chartOfAccountId) || new Decimal(0);
      const stored = new Decimal(ca.balance.toString()).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      if (!stored.equals(expected)) {
        cashChanges.push({
          id: ca.id,
          code: ca.code,
          name: ca.name,
          before: stored.toFixed(4),
          after: expected.toFixed(4),
          drift: stored.minus(expected).toFixed(4),
        });
      }
    }

    console.log(
      `\nOrg ${org.code} (${org.name}): ${jeTotals._count} entries balanced (Dr/Cr = ${totalDr.toFixed(4)})`
    );
    console.log(`  ChartOfAccount drifts: ${coaChanges.length}`);
    for (const c of coaChanges) {
      console.log(`    ${c.code} ${c.name}: ${c.before} -> ${c.after} (drift ${c.drift})`);
    }
    console.log(`  CashAccount drifts: ${cashChanges.length}`);
    for (const c of cashChanges) {
      console.log(`    ${c.code} ${c.name}: ${c.before} -> ${c.after} (drift ${c.drift})`);
    }

    if (apply && (coaChanges.length > 0 || cashChanges.length > 0)) {
      const actor = await prisma.user.findFirst({
        where: { organizationId: org.id, status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });

      await prisma.$transaction(async (tx) => {
        for (const c of coaChanges) {
          await tx.chartOfAccount.update({
            where: { id: c.id },
            data: { balance: new Decimal(c.after).toFixed(4) },
          });
        }
        for (const c of cashChanges) {
          await tx.cashAccount.update({
            where: { id: c.id },
            data: { balance: new Decimal(c.after).toFixed(4) },
          });
        }
        if (actor) {
          await tx.auditEvent.create({
            data: {
              organizationId: org.id,
              actorId: actor.id,
              action: "accounting.projections.reconciled",
              entityType: "Organization",
              entityId: org.id,
              metadata: JSON.stringify({
                reason: "Reconciled cached balance projections to immutable journal_lines sum",
                journalEntryCount: jeTotals._count,
                totalDebit: totalDr.toFixed(4),
                totalCredit: totalCr.toFixed(4),
                chartOfAccountChanges: coaChanges,
                cashAccountChanges: cashChanges,
              }),
            },
          });
        }
      });

      console.log(`  Applied reconciliation atomically and recorded audit event.`);
    }
  }
}

main()
  .catch((err) => {
    console.error("Reconciliation failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

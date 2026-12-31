import Decimal from "decimal.js";
import React from "react";
import { getCurrentUser, requirePermission } from "@/lib/permissions/auth-guard";
import { prisma } from "@/lib/db/prisma";
import { getTodayBusinessDate, parseBusinessDateToUtcMidnight } from "@/lib/dates/dates";
import { toDecimal } from "@/lib/money/money";
import { DueCollectionClient, DueLoanItem } from "./DueCollectionClient";

export default async function DueCollectionPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  requirePermission(user, "collection.receipt.create");

  const todayStr = getTodayBusinessDate();
  const todayUtcMidnight = parseBusinessDateToUtcMidnight(todayStr);

  const [loanAccounts, cashAccounts, groups, organization, branch] = await Promise.all([
    prisma.loanAccount.findMany({
      where: {
        organizationId: user.organizationId,
        status: "ACTIVE",
        installments: {
          some: {
            status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] },
            dueDate: { lt: todayUtcMidnight },
          },
        },
      },
      include: {
        customer: {
          include: {
            group: true,
            customerGroups: {
              include: {
                group: true,
              },
            },
          },
        },
        scheme: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        installments: {
          where: {
            status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] },
            dueDate: { lt: todayUtcMidnight },
          },
          orderBy: [{ dueDate: "asc" }, { installmentNumber: "asc" }],
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.cashAccount.findMany({
      where: { organizationId: user.organizationId, isActive: true },
      orderBy: [{ accountType: "desc" }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        accountType: true,
      },
    }),
    prisma.group.findMany({
      where: { organizationId: user.organizationId, status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        code: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: { name: true, code: true },
    }),
    prisma.branch.findFirst({
      where: { organizationId: user.organizationId, status: "ACTIVE" },
      select: { name: true, code: true },
    }),
  ]);

  const dueLoans: DueLoanItem[] = [];

  for (const acc of loanAccounts) {
    // Include strictly previous-date unpaid installments and accumulate total due
    const overdueInstallments = acc.installments.filter(
      (i) => new Date(i.dueDate).toISOString().slice(0, 10) < todayStr
    );
    if (overdueInstallments.length === 0) continue;

    const oldestInst = overdueInstallments[0]!;
    const latestInst = overdueInstallments[overdueInstallments.length - 1]!;
    const instDueDate = new Date(oldestInst.dueDate);
    const instDueStr = instDueDate.toISOString().slice(0, 10);
    const latestDueStr = new Date(latestInst.dueDate).toISOString().slice(0, 10);
    const diffTime = todayUtcMidnight.getTime() - instDueDate.getTime();
    const daysPastDue = Math.max(1, Math.floor(diffTime / (1000 * 60 * 60 * 24)));

    let principalDueSum = new Decimal(0);
    let interestDueSum = new Decimal(0);
    let totalDueSum = new Decimal(0);
    let remainingDueSum = new Decimal(0);
    let hasPartial = false;

    for (const i of overdueInstallments) {
      const pRem = Decimal.max(0, toDecimal(i.principalDue).minus(toDecimal(i.principalPaid)));
      const intRem = Decimal.max(0, toDecimal(i.interestDue).minus(toDecimal(i.interestPaid)));
      const tDue = toDecimal(i.totalDue);
      const tRem = Decimal.max(0, tDue.minus(toDecimal(i.totalPaid)));

      principalDueSum = principalDueSum.plus(pRem);
      interestDueSum = interestDueSum.plus(intRem);
      totalDueSum = totalDueSum.plus(tDue);
      remainingDueSum = remainingDueSum.plus(tRem);
      if (i.status === "PARTIALLY_PAID" || toDecimal(i.totalPaid).gt(0)) {
        hasPartial = true;
      }
    }

    if (remainingDueSum.lte(0)) continue;

    const principalDue = principalDueSum.toFixed(2);
    const interestDue = interestDueSum.toFixed(2);
    const remainingDue = remainingDueSum.toFixed(2);
    const primaryGroup = acc.customer.group;
    const secondaryGroup = acc.customer.customerGroups?.[0]?.group;
    const group = primaryGroup || secondaryGroup;
    const groupIds = [
      acc.customer.groupId,
      acc.customer.group?.id,
      ...(acc.customer.customerGroups?.map((cg) => cg.group?.id || cg.groupId) || []),
    ].filter(Boolean) as string[];

    dueLoans.push({
      id: acc.id,
      loanAccountNumber: acc.loanAccountNumber,
      principalOutstanding: acc.principalOutstanding.toString(),
      customer: {
        id: acc.customer.id,
        customerCode: acc.customer.customerCode,
        fullName: acc.customer.fullName,
        guardianName: acc.customer.guardianName,
        phone: acc.customer.phone,
        groupId: group?.id || acc.customer.groupId || null,
        groupName: group?.name || "Assigned Group",
        groupIds,
      },
      scheme: {
        id: acc.scheme.id,
        name: acc.scheme.name,
        code: acc.scheme.code,
      },
      installment: {
        id: oldestInst.id,
        installmentNumber: oldestInst.installmentNumber,
        dueDate: instDueStr,
        latestDueDate: latestDueStr,
        overdueCount: overdueInstallments.length,
        installmentNumbers: overdueInstallments.map((i) => i.installmentNumber),
        principalDue,
        interestDue,
        totalDue: totalDueSum.toFixed(2),
        remainingDue,
        status: hasPartial ? "PARTIALLY_PAID" : oldestInst.status,
        daysPastDue,
      },
    });
  }

  // Sort by days past due descending (most urgent dues first)
  dueLoans.sort((a, b) => b.installment.daysPastDue - a.installment.daysPastDue);

  const orgInfo = {
    name: organization?.name || "RPS RAYHAN TECH",
    branchName: branch?.name || "HEAD OFFICE BRANCH",
    gstin: "19AABCR1234F1Z5",
    helpline: "+91 98765 43210",
  };

  return (
    <DueCollectionClient
      currentUserId={user.userId}
      loans={dueLoans}
      cashAccounts={cashAccounts}
      groups={groups}
      orgInfo={orgInfo}
    />
  );
}

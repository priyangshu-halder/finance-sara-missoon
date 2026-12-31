import React from "react";
import { getCurrentUser, requirePermission } from "@/lib/permissions/auth-guard";
import { prisma } from "@/lib/db/prisma";
import { getCollectionReceipts } from "@/modules/collections/collection-receipt-service";
import { getOverdueQueue } from "@/modules/collections/overdue-service";
import { getTodayBusinessDate } from "@/lib/dates/dates";
import { CollectionsClient } from "./CollectionsClient";

export default async function CollectionsPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  requirePermission(user, "collection.receipt.create");

  const [
    receiptsResult,
    overdueResult,
    cashAccounts,
    loanAccounts,
    groups,
    organization,
    branch,
  ] = await Promise.all([
    getCollectionReceipts(user, { limit: 100 }),
    getOverdueQueue(user, {}),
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
    prisma.loanAccount.findMany({
      where: {
        organizationId: user.organizationId,
        status: "ACTIVE",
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
          where: { status: { in: ["PENDING", "PARTIALLY_PAID"] } },
          orderBy: { installmentNumber: "asc" },
          take: 3,
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.group.findMany({
      where: { organizationId: user.organizationId, status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        code: true,
        meetingDay: true,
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

  // Map active loan accounts into daily collection items
  const dailyLoans = loanAccounts.map((acc) => {
    const inst = acc.installments[0];
    const principalDue = inst ? (Number(inst.principalDue) - Number(inst.principalPaid)).toFixed(2) : "0.00";
    const interestDue = inst ? (Number(inst.interestDue) - Number(inst.interestPaid)).toFixed(2) : "0.00";
    const remainingDue = inst
      ? (Number(inst.totalDue) - Number(inst.totalPaid)).toFixed(2)
      : parseFloat(acc.principalOutstanding.toString()).toFixed(2);

    const primaryGroup = acc.customer.group;
    const secondaryGroup = acc.customer.customerGroups?.[0]?.group;
    const group = primaryGroup || secondaryGroup;
    const groupIds = [
      acc.customer.groupId,
      acc.customer.group?.id,
      ...(acc.customer.customerGroups?.map((cg) => cg.group?.id || cg.groupId) || []),
    ].filter(Boolean) as string[];

    const groupMeetingDays = Array.from(
      new Set(
        [
          primaryGroup?.meetingDay,
          ...(acc.customer.customerGroups?.map((cg) => cg.group?.meetingDay) || []),
        ]
          .filter((d): d is string => Boolean(d && d.trim()))
          .map((d) => d.trim().toUpperCase())
      )
    );

    return {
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
        groupCode: group?.code || null,
        groupMeetingDay: group?.meetingDay ? group.meetingDay.toUpperCase() : null,
        groupMeetingDays,
        groupIds,
      },
      scheme: {
        id: acc.scheme.id,
        name: acc.scheme.name,
        code: acc.scheme.code,
      },
      currentInstallment: inst
        ? {
            id: inst.id,
            installmentNumber: inst.installmentNumber,
            dueDate: inst.dueDate.toISOString().slice(0, 10),
            principalDue,
            interestDue,
            totalDue: (Number(inst.totalDue)).toFixed(2),
            remainingDue: Number(remainingDue) > 0 ? remainingDue : "0.00",
            status: inst.status,
          }
        : null,
    };
  });

  const serializedReceipts = JSON.parse(JSON.stringify(receiptsResult.items));
  const serializedOverdue = JSON.parse(JSON.stringify(overdueResult));

  const orgInfo = {
    name: organization?.name || "RPS RAYHAN TECH",
    branchName: branch?.name || "HEAD OFFICE BRANCH",
    gstin: "19AABCR1234F1Z5",
    helpline: "+91 98765 43210",
  };

  const initialBusinessDate = getTodayBusinessDate();

  return (
    <CollectionsClient
      currentUserId={user.userId}
      initialBusinessDate={initialBusinessDate}
      receipts={serializedReceipts}
      overdueData={serializedOverdue}
      dailyLoans={dailyLoans}
      cashAccounts={cashAccounts}
      groups={groups}
      orgInfo={orgInfo}
    />
  );
}

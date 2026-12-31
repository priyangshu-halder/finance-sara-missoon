import React from "react";
import { redirect } from "next/navigation";
import { getCurrentUser, requireSuperAdmin } from "@/lib/permissions/auth-guard";
import { prisma } from "@/lib/db/prisma";
import { getTodayBusinessDate } from "@/lib/dates/dates";
import { BackdatedEntriesClient } from "./BackdatedEntriesClient";

export default async function BackdatedEntriesPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  requireSuperAdmin(user);

  const orgId = user.organizationId;

  const [
    customers,
    schemes,
    approvedApplications,
    activeLoans,
    savingsAccounts,
    depositProducts,
    termDeposits,
    expenseCategories,
    expenseCoas,
    approvedExpenses,
    cashAccounts,
  ] = await Promise.all([
    prisma.customer.findMany({
      where: { organizationId: orgId, status: "ACTIVE" },
      select: { id: true, customerCode: true, fullName: true, phone: true },
      orderBy: { fullName: "asc" },
      take: 500,
    }),
    prisma.loanScheme.findMany({
      where: { organizationId: orgId, status: "PUBLISHED" },
      include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
      orderBy: { name: "asc" },
    }),
    prisma.loanApplication.findMany({
      where: { organizationId: orgId, status: "APPROVED" },
      include: {
        customer: { select: { id: true, customerCode: true, fullName: true } },
        scheme: {
          select: {
            id: true,
            code: true,
            name: true,
            versions: {
              orderBy: { versionNumber: "desc" },
              take: 1,
              select: { repaymentFrequency: true },
            },
          },
        },
      },
      orderBy: { approvedAt: "desc" },
      take: 200,
    }),
    prisma.loanAccount.findMany({
      where: { organizationId: orgId, status: "ACTIVE" },
      include: {
        customer: { select: { id: true, customerCode: true, fullName: true } },
        scheme: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    prisma.savingsAccount.findMany({
      where: { organizationId: orgId, status: { not: "REJECTED" } },
      include: {
        customer: { select: { id: true, customerCode: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    prisma.depositProduct.findMany({
      where: { organizationId: orgId, status: "ACTIVE" },
      orderBy: { name: "asc" },
    }),
    prisma.termDepositAccount.findMany({
      where: { organizationId: orgId, status: "ACTIVE" },
      include: {
        customer: { select: { id: true, customerCode: true, fullName: true } },
        product: { select: { id: true, code: true, name: true, productType: true, termMonths: true } },
        rdInstallments: {
          where: { status: { in: ["PENDING", "OVERDUE"] } },
          orderBy: { installmentNumber: "asc" },
          take: 24,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    prisma.expenseCategory.findMany({
      where: { organizationId: orgId },
      orderBy: { name: "asc" },
    }),
    prisma.chartOfAccount.findMany({
      where: { organizationId: orgId, accountType: "EXPENSE", isActive: true },
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    prisma.expense.findMany({
      where: { organizationId: orgId, status: "APPROVED" },
      select: {
        id: true,
        voucherNumber: true,
        category: true,
        amount: true,
        expenseDate: true,
        payee: true,
      },
      orderBy: { expenseDate: "asc" },
      take: 200,
    }),
    prisma.cashAccount.findMany({
      where: { organizationId: orgId, isActive: true },
      select: { id: true, code: true, name: true, accountType: true, balance: true },
      orderBy: [{ accountType: "desc" }, { code: "asc" }],
    }),
  ]);

  const defaultDate = getTodayBusinessDate();

  return (
    <BackdatedEntriesClient
      defaultDate={defaultDate}
      isSuperAdmin={user.isSuperAdmin}
      userPermissions={Array.from(user.permissions)}
      customers={JSON.parse(JSON.stringify(customers))}
      schemes={JSON.parse(JSON.stringify(schemes))}
      approvedApplications={JSON.parse(JSON.stringify(approvedApplications))}
      activeLoans={JSON.parse(JSON.stringify(activeLoans))}
      savingsAccounts={JSON.parse(JSON.stringify(savingsAccounts.filter((a) => a.status === "ACTIVE")))}
      allSavingsCustomerEntries={savingsAccounts.map((a) => ({
        customerId: a.customerId,
        accountNumber: a.accountNumber,
      }))}
      depositProducts={JSON.parse(JSON.stringify(depositProducts))}
      termDeposits={JSON.parse(JSON.stringify(termDeposits))}
      expenseCategories={JSON.parse(JSON.stringify(expenseCategories))}
      expenseCoas={JSON.parse(JSON.stringify(expenseCoas))}
      approvedExpenses={JSON.parse(JSON.stringify(approvedExpenses))}
      cashAccounts={JSON.parse(JSON.stringify(cashAccounts))}
    />
  );
}

import React from "react";
import Link from "next/link";
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
} from "lucide-react";
import { getCurrentUser, hasPermission } from "@/lib/permissions/auth-guard";
import { getDailySheet } from "@/modules/accounting/ledger-service";
import { Card, CardContent } from "@/components/ui/Card";
import { getTodayBusinessDate } from "@/lib/dates/dates";
import { Money, toDecimal } from "@/lib/money/money";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const todayDate = getTodayBusinessDate();
  const canReadAccounting = hasPermission(user, "accounting.ledger.read");

  if (!canReadAccounting) {
    return (
      <div className="max-w-5xl mx-auto">
        <Card>
          <CardContent className="p-6 text-sm text-slate-600">
            You do not have permission to view today&apos;s accounting summary.
          </CardContent>
        </Card>
      </div>
    );
  }

  let dailySheet: Awaited<ReturnType<typeof getDailySheet>> | null = null;
  let loadError = false;

  try {
    dailySheet = await getDailySheet(user, {
      organizationId: user.organizationId,
      businessDate: todayDate,
      cashAccountId: "ALL",
    });
  } catch (err) {
    console.error("Dashboard accounting summary error:", err);
    loadError = true;
  }

  if (loadError || !dailySheet) {
    return (
      <div className="max-w-5xl mx-auto">
        <Card className="border-rose-200 bg-rose-50">
          <CardContent className="p-6 text-sm text-rose-700">
            Unable to load today&apos;s accounting summary. Please try again.
          </CardContent>
        </Card>
      </div>
    );
  }

  const openingCash = Money.from(dailySheet.summary.openingCash).toDisplayString(true);
  const totalReceived = Money.from(dailySheet.summary.totalReceived).toDisplayString(true);
  const totalPayment = Money.from(dailySheet.summary.totalPayment).toDisplayString(true);
  const cashInHand = Money.from(dailySheet.summary.closingCash).toDisplayString(true);
  const isNegative = dailySheet.summary.isNegative;

  const receivedBreakdown = [
    { label: "Loan Repayment", amount: dailySheet.received.repayment, alwaysShow: true },
    { label: "Advance Collection", amount: dailySheet.received.advance, alwaysShow: true },
    { label: "Savings Deposit", amount: dailySheet.received.savingsDeposit, alwaysShow: true },
    { label: "RD Collection", amount: dailySheet.received.rd, alwaysShow: true },
    { label: "FD Deposit", amount: dailySheet.received.fd, alwaysShow: true },
    { label: "Loan Received", amount: dailySheet.received.loan, alwaysShow: false },
    { label: "Bank Transfer", amount: dailySheet.received.bankTransfer, alwaysShow: false },
    { label: "Miscellaneous", amount: dailySheet.received.miscellaneous, alwaysShow: true },
  ].filter((row) => row.alwaysShow || !toDecimal(row.amount).isZero());

  const paymentBreakdown = [
    { label: "Loan Disbursement", amount: dailySheet.payment.loanPayment, alwaysShow: true },
    { label: "Savings Withdrawal", amount: dailySheet.payment.savingsWithdrawal, alwaysShow: true },
    { label: "Expenses", amount: dailySheet.payment.expenses, alwaysShow: true },
    { label: "Bank Transfer", amount: dailySheet.payment.bankTransfer, alwaysShow: false },
    { label: "Miscellaneous", amount: dailySheet.payment.miscellaneous, alwaysShow: true },
  ].filter((row) => row.alwaysShow || !toDecimal(row.amount).isZero());

  const items = [
    {
      label: "Today's Opening",
      value: openingCash,
      icon: Wallet,
      iconBg: "bg-slate-100 text-slate-700",
      valueColor: "text-slate-900",
    },
    {
      label: "Total Received",
      value: totalReceived,
      icon: ArrowDownLeft,
      iconBg: "bg-emerald-50 text-emerald-600",
      valueColor: "text-emerald-700",
    },
    {
      label: "Total Payment",
      value: totalPayment,
      icon: ArrowUpRight,
      iconBg: "bg-rose-50 text-rose-600",
      valueColor: "text-rose-700",
    },
    {
      label: "Cash in Hand",
      value: cashInHand,
      icon: Banknote,
      iconBg: isNegative ? "bg-rose-50 text-rose-600" : "bg-blue-50 text-blue-600",
      valueColor: isNegative ? "text-rose-700" : "text-blue-700",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <CardContent className="p-6 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    {item.label}
                  </p>
                  <p className={`text-2xl font-bold mt-1.5 truncate ${item.valueColor}`}>
                    {item.value}
                  </p>
                </div>
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${item.iconBg}`}
                >
                  <Icon className="h-6 w-6" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Second Row: Today's Received & Payment Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-emerald-200/70">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <ArrowDownLeft className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Today&apos;s Total Received
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {todayDate}
                  </p>
                </div>
              </div>
              <Link
                href={`/accounting?tab=daily-sheet&date=${todayDate}&cashAccountId=ALL`}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline shrink-0"
              >
                View Sheet
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {receivedBreakdown.map((row) => (
                <div
                  key={row.label}
                  className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5"
                >
                  <p className="text-[11px] font-medium text-slate-500 truncate">
                    {row.label}
                  </p>
                  <p className="text-sm font-bold font-mono text-slate-900 mt-1">
                    {Money.from(row.amount).toDisplayString(true)}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Total Received Today
              </span>
              <span className="text-lg font-extrabold font-mono text-emerald-700">
                {totalReceived}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-rose-200/70">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <ArrowUpRight className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Today&apos;s Payment
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {todayDate}
                  </p>
                </div>
              </div>
              <Link
                href={`/accounting?tab=daily-sheet&date=${todayDate}&cashAccountId=ALL`}
                className="text-xs font-semibold text-rose-700 hover:text-rose-800 hover:underline shrink-0"
              >
                View Sheet
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {paymentBreakdown.map((row) => (
                <div
                  key={row.label}
                  className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5"
                >
                  <p className="text-[11px] font-medium text-slate-500 truncate">
                    {row.label}
                  </p>
                  <p className="text-sm font-bold font-mono text-slate-900 mt-1">
                    {Money.from(row.amount).toDisplayString(true)}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Total Payment Today
              </span>
              <span className="text-lg font-extrabold font-mono text-rose-700">
                {totalPayment}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

import React from "react";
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
import { Money } from "@/lib/money/money";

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
    <div className="max-w-7xl mx-auto">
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
    </div>
  );
}

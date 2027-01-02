"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock,
  Landmark,
  Percent,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Table,
  TableBody,
  TableCell,
  TableEmptyState,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { getTodayBusinessDate } from "@/lib/dates/dates";

type IncomeType = "INVESTING" | "SERVICE_CHARGE" | "MISCELLANEOUS";
type PaymentMethod = "CASH" | "BANK_TRANSFER" | "UPI" | "CHEQUE";
type EntryStatus = "PENDING_APPROVAL" | "APPROVED" | "REJECTED";

interface LoanLookupItem {
  id: string;
  loanAccountNumber: string;
  customerName: string;
  customerCode: string;
  principalDisbursed: string;
  status: string;
}

interface OtherIncomeEntryItem {
  id: string;
  entryId: string;
  incomeType: IncomeType;
  amount: string;
  businessDate: string;
  paymentMethod: PaymentMethod;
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
  status: EntryStatus;
  makerId: string | null;
  makerName: string;
  requestedAt: string;
  checkerId: string | null;
  checkerName: string | null;
  reviewedAt: string | null;
  reviewComments: string | null;
  journalEntryId: string | null;
}

interface OtherIncomeClientProps {
  entries: OtherIncomeEntryItem[];
  initialServiceChargePercent: string;
  currentUserId: string;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  canCreate: boolean;
  canApprove: boolean;
}

const INCOME_TYPE_META: Record<
  IncomeType,
  { label: string; coaCode: string; badgeVariant: "info" | "success" | "neutral"; hint: string }
> = {
  INVESTING: {
    label: "Investing",
    coaCode: "4005",
    badgeVariant: "info",
    hint: "Cash received from investors or external funding sources (Cr 4005 Investing Income)",
  },
  SERVICE_CHARGE: {
    label: "Service Charge",
    coaCode: "4006",
    badgeVariant: "success",
    hint: "Service charge calculated manually or from a read-only loan amount lookup (Cr 4006 Service Charge Income)",
  },
  MISCELLANEOUS: {
    label: "Miscellaneous",
    coaCode: "4007",
    badgeVariant: "neutral",
    hint: "Miscellaneous cash received for other operational purposes (Cr 4007 Miscellaneous Income)",
  },
};

function computePercentAmount(baseRaw: string, percentRaw: string): string | null {
  try {
    const b = baseRaw.trim();
    const p = percentRaw.trim();
    if (!b || !p) return null;
    const base = new Decimal(b);
    const pct = new Decimal(p);
    if (base.lte(0) || pct.lt(0) || pct.gt(100)) return null;
    return base.times(pct).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
  } catch {
    return null;
  }
}

function formatInr(val: string | number): string {
  const d = new Decimal(val || "0");
  return `₹${Number(d.toFixed(2)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function OtherIncomeClient({
  entries,
  initialServiceChargePercent,
  currentUserId,
  isSuperAdmin,
  isAdmin,
  canCreate,
  canApprove,
}: OtherIncomeClientProps) {
  const router = useRouter();
  const today = useMemo(() => getTodayBusinessDate(), []);

  // Global feedback banners
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Superadmin predefined service charge percentage
  const [serviceChargePercent, setServiceChargePercent] = useState(initialServiceChargePercent);
  const [percentDraft, setPercentDraft] = useState(initialServiceChargePercent);
  const [isSavingPercent, setIsSavingPercent] = useState(false);

  // Maker entry form state
  const [incomeType, setIncomeType] = useState<IncomeType>("INVESTING");
  const [amount, setAmount] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [description, setDescription] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [businessDate, setBusinessDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Service charge calculation helper state (read-only loan lookup)
  const [calcMode, setCalcMode] = useState<"MANUAL" | "LOAN_LOOKUP">("MANUAL");
  const [manualBaseAmount, setManualBaseAmount] = useState("");
  const [manualPercent, setManualPercent] = useState(initialServiceChargePercent);
  const [loanSearchQuery, setLoanSearchQuery] = useState("");
  const [loanResults, setLoanResults] = useState<LoanLookupItem[]>([]);
  const [isSearchingLoans, setIsSearchingLoans] = useState(false);
  const [selectedLoan, setSelectedLoan] = useState<LoanLookupItem | null>(null);

  // Table filter state
  const [statusFilter, setStatusFilter] = useState<"ALL" | EntryStatus>("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | IncomeType>("ALL");
  const [tableSearch, setTableSearch] = useState("");

  // Checker review modal state
  const [reviewingEntry, setReviewingEntry] = useState<OtherIncomeEntryItem | null>(null);
  const [reviewComments, setReviewComments] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isReviewLoading, setIsReviewLoading] = useState(false);

  // KPIs computed using exact Decimal math
  const stats = useMemo(() => {
    let totalApproved = new Decimal(0);
    let investing = new Decimal(0);
    let serviceCharge = new Decimal(0);
    let miscellaneous = new Decimal(0);
    let pendingCount = 0;

    for (const e of entries) {
      if (e.status === "PENDING_APPROVAL") {
        pendingCount += 1;
      } else if (e.status === "APPROVED") {
        const amt = new Decimal(e.amount || "0");
        totalApproved = totalApproved.plus(amt);
        if (e.incomeType === "INVESTING") investing = investing.plus(amt);
        else if (e.incomeType === "SERVICE_CHARGE") serviceCharge = serviceCharge.plus(amt);
        else if (e.incomeType === "MISCELLANEOUS") miscellaneous = miscellaneous.plus(amt);
      }
    }

    return {
      totalApproved: totalApproved.toFixed(2),
      investing: investing.toFixed(2),
      serviceCharge: serviceCharge.toFixed(2),
      miscellaneous: miscellaneous.toFixed(2),
      pendingCount,
    };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return entries.filter((e) => {
      if (statusFilter !== "ALL" && e.status !== statusFilter) return false;
      if (typeFilter !== "ALL" && e.incomeType !== typeFilter) return false;
      if (!q) return true;
      const hay = [
        e.sourceName || "",
        e.description || "",
        e.referenceNo || "",
        e.loanReferenceNumber || "",
        e.cashAccountLabel || "",
        e.makerName || "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [entries, statusFilter, typeFilter, tableSearch]);

  const resetForm = () => {
    setAmount("");
    setSourceName("");
    setDescription("");
    setReferenceNo("");
    setManualBaseAmount("");
    setSelectedLoan(null);
    setLoanResults([]);
    setLoanSearchQuery("");
  };

  const handleSaveServiceChargePercent = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPercent(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/other-income/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ percent: percentDraft }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to update default service charge percentage");
      }

      setServiceChargePercent(data.percent);
      setPercentDraft(data.percent);
      setManualPercent(data.percent);

      if (incomeType === "SERVICE_CHARGE" && calcMode === "LOAN_LOOKUP" && selectedLoan) {
        const computed = computePercentAmount(selectedLoan.principalDisbursed, data.percent);
        if (computed !== null) setAmount(computed);
      }

      setSuccessMsg(`Predefined service charge percentage updated to ${data.percent}%.`);
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsSavingPercent(false);
    }
  };

  const handleManualCalcChange = (nextBase: string, nextPct: string) => {
    setManualBaseAmount(nextBase);
    setManualPercent(nextPct);
    const computed = computePercentAmount(nextBase, nextPct);
    if (computed !== null) {
      setAmount(computed);
    }
  };

  const handleSearchLoans = async () => {
    setIsSearchingLoans(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (loanSearchQuery.trim()) params.set("search", loanSearchQuery.trim());
      const res = await fetch(`/api/other-income/loans?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to search loans");
      }
      setLoanResults(data.items || []);
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsSearchingLoans(false);
    }
  };

  const handleSelectLoan = (loan: LoanLookupItem) => {
    setSelectedLoan(loan);
    const computed = computePercentAmount(loan.principalDisbursed, serviceChargePercent);
    if (computed !== null) {
      setAmount(computed);
    }
    setSourceName(loan.customerName);
    setDescription(
      `Service charge (${serviceChargePercent}%) on loan ${loan.loanAccountNumber} - ${loan.customerName}`
    );
    setLoanResults([]);
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const amtDec = new Decimal(amount || "0");
      if (amtDec.lte(0)) {
        throw new Error("Please enter an amount greater than zero.");
      }

      const payload: Record<string, unknown> = {
        incomeType,
        amount: amtDec.toFixed(2),
        businessDate,
        paymentMethod,
        sourceName: sourceName.trim() || undefined,
        description: description.trim() || undefined,
        referenceNo: referenceNo.trim() || undefined,
      };

      if (incomeType === "SERVICE_CHARGE") {
        payload.calculationMode = calcMode;
        if (calcMode === "MANUAL") {
          if (manualBaseAmount.trim()) payload.baseAmount = manualBaseAmount.trim();
          if (manualPercent.trim()) payload.appliedPercent = manualPercent.trim();
        } else if (selectedLoan) {
          payload.baseAmount = selectedLoan.principalDisbursed;
          payload.appliedPercent = serviceChargePercent;
          payload.loanReferenceNumber = selectedLoan.loanAccountNumber;
        }
      }

      const res = await fetch("/api/other-income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to submit other income request");
      }

      setSuccessMsg(
        `${INCOME_TYPE_META[incomeType].label} entry of ${formatInr(amtDec.toFixed(2))} submitted for checker verification. It will appear in accounting records after approval.`
      );
      resetForm();
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApproveEntry = async () => {
    if (!reviewingEntry) return;
    setIsReviewLoading(true);
    setReviewError(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`/api/other-income/${reviewingEntry.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reviewComments.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to approve entry");
      }

      setSuccessMsg(
        `${INCOME_TYPE_META[reviewingEntry.incomeType].label} income of ${formatInr(reviewingEntry.amount)} approved and posted to accounting (${reviewingEntry.coaCode}).`
      );
      setReviewingEntry(null);
      setReviewComments("");
      router.refresh();
    } catch (err: unknown) {
      setReviewError((err as Error).message);
    } finally {
      setIsReviewLoading(false);
    }
  };

  const handleRejectEntry = async () => {
    if (!reviewingEntry) return;
    if (reviewComments.trim().length < 3) {
      setReviewError("Please provide a rejection reason (at least 3 characters).");
      return;
    }

    setIsReviewLoading(true);
    setReviewError(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`/api/other-income/${reviewingEntry.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reviewComments.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to reject entry");
      }

      setSuccessMsg(
        `${INCOME_TYPE_META[reviewingEntry.incomeType].label} request of ${formatInr(reviewingEntry.amount)} rejected.`
      );
      setReviewingEntry(null);
      setReviewComments("");
      router.refresh();
    } catch (err: unknown) {
      setReviewError((err as Error).message);
    } finally {
      setIsReviewLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <TrendingUp className="h-7 w-7 text-emerald-600" />
            Other Income & Cash Receipts
          </h1>
          <p className="text-sm text-slate-500">
            Record incoming cash from investing, service charges, and miscellaneous sources with checker verification.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="warning" className="text-xs font-semibold px-3 py-1">
            <Clock className="h-3.5 w-3.5 mr-1" />
            {stats.pendingCount} Pending Verification
          </Badge>
        </div>
      </div>

      {/* Feedback banners */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-500 hover:text-rose-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg(null)} className="text-emerald-500 hover:text-emerald-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border border-emerald-200 bg-emerald-50/40 shadow-sm">
          <CardContent className="p-4">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Total Approved Other Income
            </span>
            <p className="text-2xl font-black text-emerald-950 mt-1">{formatInr(stats.totalApproved)}</p>
            <p className="text-[11px] text-emerald-700 mt-0.5">Posted to accounting ledger</p>
          </CardContent>
        </Card>
        <Card className="border border-slate-200 shadow-sm">
          <CardContent className="p-4">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Investing (4005)
            </span>
            <p className="text-xl font-extrabold text-slate-900 mt-1">{formatInr(stats.investing)}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Shown in Other Income</p>
          </CardContent>
        </Card>
        <Card className="border border-slate-200 shadow-sm">
          <CardContent className="p-4">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Service Charges (4006)
            </span>
            <p className="text-xl font-extrabold text-slate-900 mt-1">{formatInr(stats.serviceCharge)}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Shown in Other Income</p>
          </CardContent>
        </Card>
        <Card className="border border-slate-200 shadow-sm">
          <CardContent className="p-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Miscellaneous (4007)
            </span>
            <p className="text-xl font-extrabold text-slate-900 mt-1">{formatInr(stats.miscellaneous)}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Shown in Miscellaneous</p>
          </CardContent>
        </Card>
      </div>

      {/* Superadmin Service Charge % Config Bar */}
      {isSuperAdmin && (
        <Card className="border border-indigo-200 bg-indigo-50/40 shadow-sm">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-indigo-100 text-indigo-700 shrink-0">
                <Settings className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-indigo-950">
                  Predefined Service Charge Percentage (Superadmin)
                </h2>
                <p className="text-xs text-indigo-700">
                  Used strictly to auto-calculate service charge amounts when looking up an existing loan.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveServiceChargePercent} className="flex items-center gap-2">
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={percentDraft}
                  onChange={(e) => setPercentDraft(e.target.value)}
                  className="w-28 pl-3 pr-7 py-1.5 text-sm font-bold border border-indigo-300 rounded-lg bg-white text-indigo-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
                <Percent className="absolute right-2 top-2 h-3.5 w-3.5 text-indigo-500" />
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={isSavingPercent}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                {isSavingPercent ? "Saving..." : "Save %"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Maker Entry Form */}
      {canCreate && (
        <Card className="border border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-emerald-600" />
                  New Other Income Request (Maker Entry)
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  {INCOME_TYPE_META[incomeType].hint}
                </CardDescription>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs">
                {(["INVESTING", "SERVICE_CHARGE", "MISCELLANEOUS"] as IncomeType[]).map((t) => (
                  <button
                    type="button"
                    key={t}
                    onClick={() => {
                      setIncomeType(t);
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`px-3 py-1.5 rounded-md font-semibold transition ${
                      incomeType === t
                        ? "bg-white text-emerald-700 shadow-xs font-bold"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {INCOME_TYPE_META[t].label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-4">
            <form onSubmit={handleSubmitEntry} className="space-y-4">
              {/* Service Charge Calculator Helper */}
              {incomeType === "SERVICE_CHARGE" && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                      <Calculator className="h-4 w-4 text-emerald-600" />
                      Service Charge Calculator (Read-Only Helper)
                    </div>

                    <div className="flex items-center gap-1 bg-white border border-slate-200 p-0.5 rounded-lg text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setCalcMode("MANUAL");
                          setSelectedLoan(null);
                          setLoanResults([]);
                        }}
                        className={`px-2.5 py-1 rounded-md font-semibold transition ${
                          calcMode === "MANUAL"
                            ? "bg-emerald-600 text-white"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Manual Amount & %
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalcMode("LOAN_LOOKUP")}
                        className={`px-2.5 py-1 rounded-md font-semibold transition ${
                          calcMode === "LOAN_LOOKUP"
                            ? "bg-emerald-600 text-white"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Fetch from Loan
                      </button>
                    </div>
                  </div>

                  {calcMode === "MANUAL" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Base Amount (₹)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={manualBaseAmount}
                          onChange={(e) => handleManualCalcChange(e.target.value, manualPercent)}
                          placeholder="e.g. 50000"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Percentage (%)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={manualPercent}
                          onChange={(e) => handleManualCalcChange(manualBaseAmount, e.target.value)}
                          placeholder="e.g. 2"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                          <input
                            type="text"
                            value={loanSearchQuery}
                            onChange={(e) => setLoanSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleSearchLoans();
                              }
                            }}
                            placeholder="Search loan by account number, customer name, or code..."
                            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isSearchingLoans}
                          onClick={handleSearchLoans}
                          className="text-xs font-semibold bg-white"
                        >
                          {isSearchingLoans ? "Searching..." : "Search Loans"}
                        </Button>
                      </div>

                      <p className="text-[11px] text-slate-500">
                        Predefined rate set by Superadmin:{" "}
                        <strong className="text-slate-800">{serviceChargePercent}%</strong>. Selecting
                        a loan only fetches its amount for calculation — loan records are not altered or linked.
                      </p>

                      {loanResults.length > 0 && (
                        <div className="border border-slate-200 rounded-lg overflow-hidden bg-white max-h-52 overflow-y-auto">
                          <Table>
                            <TableHeader className="bg-slate-50">
                              <TableRow>
                                <TableHead className="text-xs font-bold">Loan No.</TableHead>
                                <TableHead className="text-xs font-bold">Customer</TableHead>
                                <TableHead className="text-xs font-bold text-right">Loan Amount</TableHead>
                                <TableHead className="text-xs font-bold text-right">Action</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {loanResults.map((loan) => (
                                <TableRow key={loan.id} className="hover:bg-slate-50">
                                  <TableCell className="font-mono text-xs font-semibold">
                                    {loan.loanAccountNumber}
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    {loan.customerName}{" "}
                                    <span className="text-slate-400">({loan.customerCode})</span>
                                  </TableCell>
                                  <TableCell className="text-xs font-bold text-right">
                                    {formatInr(loan.principalDisbursed)}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() => handleSelectLoan(loan)}
                                      className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                    >
                                      Select
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}

                      {selectedLoan && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <span className="font-bold text-emerald-950 font-mono">
                              {selectedLoan.loanAccountNumber}
                            </span>{" "}
                            — <span className="text-emerald-900">{selectedLoan.customerName}</span>{" "}
                            (Amount: <strong>{formatInr(selectedLoan.principalDisbursed)}</strong> ×{" "}
                            <strong>{serviceChargePercent}%</strong>)
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedLoan(null)}
                            className="text-emerald-700 hover:text-emerald-900 font-semibold"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Primary Entry Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {incomeType === "SERVICE_CHARGE" ? "Service Charge Amount (₹) *" : "Amount (₹) *"}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-base font-extrabold text-emerald-900 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                  {incomeType === "SERVICE_CHARGE" && (
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Auto-rounded to 2 decimals; editable if needed.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {incomeType === "INVESTING"
                      ? "Investor / Source Name *"
                      : "Source / Person Name"}
                  </label>
                  <input
                    type="text"
                    value={sourceName}
                    onChange={(e) => setSourceName(e.target.value)}
                    placeholder={
                      incomeType === "INVESTING"
                        ? "Name of investor or source"
                        : "Optional payer / person name"
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required={incomeType === "INVESTING"}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Payment Method *
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required
                  >
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="UPI">UPI</option>
                    <option value="CHEQUE">Cheque</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Receipt Date *
                  </label>
                  <input
                    type="date"
                    value={businessDate}
                    onChange={(e) => setBusinessDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {incomeType === "MISCELLANEOUS"
                      ? "Purpose / Description *"
                      : "Description / Remarks"}
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={
                      incomeType === "MISCELLANEOUS"
                        ? "Explain the purpose of this miscellaneous receipt"
                        : "Optional note or narration"
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required={incomeType === "MISCELLANEOUS"}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Reference No.
                  </label>
                  <input
                    type="text"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="Optional receipt / txn ref"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <p className="text-[11px] text-slate-500">
                  Submitted entries are held as <strong>Pending Verification</strong> and reflect in accounting only after a checker approves.
                </p>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm px-6"
                >
                  {isSubmitting ? "Submitting..." : "Submit for Checker Review"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Checker Review & History Table */}
      <Card className="border border-slate-200 shadow-sm">
        <CardHeader className="pb-3 border-b border-slate-100">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
                Other Income Verification & History
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                All submitted Investing, Service Charge, and Miscellaneous income entries. Pending items require checker approval to post.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
                {(
                  [
                    { key: "ALL", label: `All (${entries.length})` },
                    { key: "PENDING_APPROVAL", label: `Pending (${stats.pendingCount})` },
                    { key: "APPROVED", label: "Approved" },
                    { key: "REJECTED", label: "Rejected" },
                  ] as const
                ).map((item) => (
                  <button
                    type="button"
                    key={item.key}
                    onClick={() => setStatusFilter(item.key)}
                    className={`px-2.5 py-1 rounded-md font-medium transition ${
                      statusFilter === item.key
                        ? "bg-white text-indigo-700 shadow-xs font-bold"
                        : "text-slate-600"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as "ALL" | IncomeType)}
                className="text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
              >
                <option value="ALL">All Types</option>
                <option value="INVESTING">Investing</option>
                <option value="SERVICE_CHARGE">Service Charge</option>
                <option value="MISCELLANEOUS">Miscellaneous</option>
              </select>
            </div>
          </div>

          <div className="relative mt-3 max-w-sm">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Search source, description, ref, maker..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="font-bold">Type / CoA</TableHead>
                <TableHead className="font-bold">Source & Description</TableHead>
                <TableHead className="font-bold">Date / Mode</TableHead>
                <TableHead className="font-bold text-right">Amount</TableHead>
                <TableHead className="font-bold">Submitted By</TableHead>
                <TableHead className="text-center font-bold">Status</TableHead>
                <TableHead className="text-right font-bold">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredEntries.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="p-0">
                    <TableEmptyState message="No other income entries match the selected filters." />
                  </TableCell>
                </TableRow>
              ) : (
                filteredEntries.map((entry) => {
                  const meta = INCOME_TYPE_META[entry.incomeType];
                  const isPending = entry.status === "PENDING_APPROVAL";
                  return (
                    <TableRow
                      key={entry.id}
                      className={isPending ? "bg-amber-50/30 hover:bg-amber-50/50" : "hover:bg-slate-50/70"}
                    >
                      <TableCell className="whitespace-nowrap">
                        <Badge variant={meta.badgeVariant} className="text-[10px] font-bold">
                          {meta.label}
                        </Badge>
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                          CoA {entry.coaCode}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-xs">
                        {entry.sourceName && (
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {entry.sourceName}
                          </div>
                        )}
                        <div className="text-xs text-slate-600 truncate" title={entry.description}>
                          {entry.description}
                        </div>
                        {entry.referenceNo && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            Ref: {entry.referenceNo}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-800">{entry.businessDate}</div>
                        <div className="text-[10px] text-slate-500">{entry.paymentMethod}</div>
                      </TableCell>
                      <TableCell className="text-right text-xs font-bold text-emerald-700 whitespace-nowrap">
                        {formatInr(entry.amount)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-800">{entry.makerName}</div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(entry.requestedAt).toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge
                          variant={
                            entry.status === "APPROVED"
                              ? "success"
                              : entry.status === "REJECTED"
                              ? "danger"
                              : "warning"
                          }
                          className="text-[10px] font-bold whitespace-nowrap"
                        >
                          {entry.status === "PENDING_APPROVAL" ? "PENDING" : entry.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          type="button"
                          size="sm"
                          variant={isPending ? "primary" : "outline"}
                          onClick={() => {
                            setReviewingEntry(entry);
                            setReviewComments("");
                            setReviewError(null);
                          }}
                          className={
                            isPending
                              ? "h-7 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
                              : "h-7 text-xs font-semibold"
                          }
                        >
                          {isPending && canApprove ? "Review" : "View"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Review & Approval Modal */}
      {reviewingEntry && (() => {
        const isPending = reviewingEntry.status === "PENDING_APPROVAL";
        const isSelfSubmitted =
          !!reviewingEntry.makerId && reviewingEntry.makerId === currentUserId && !isAdmin;
        const meta = INCOME_TYPE_META[reviewingEntry.incomeType];

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-indigo-50 text-indigo-700 rounded-lg">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Review Other Income Entry
                    </h3>
                    <p className="text-xs text-slate-500">
                      {meta.label} • CoA {reviewingEntry.coaCode} ({reviewingEntry.coaName})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReviewingEntry(null);
                    setReviewError(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                {reviewError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                    <span>{reviewError}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                  <div>
                    <span className="text-slate-500 block">Income Type</span>
                    <strong className="text-slate-900">{meta.label}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Amount</span>
                    <strong className="text-base font-black text-emerald-700">
                      {formatInr(reviewingEntry.amount)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Source / Person</span>
                    <strong className="text-slate-900">{reviewingEntry.sourceName || "-"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Receipt Date</span>
                    <strong className="text-slate-900">{reviewingEntry.businessDate}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Payment Method</span>
                    <strong className="text-slate-900">{reviewingEntry.paymentMethod}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Vault</span>
                    <strong className="text-slate-900">Company Vault</strong>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500 block">Description / Purpose</span>
                    <strong className="text-slate-900">{reviewingEntry.description}</strong>
                  </div>
                  {reviewingEntry.referenceNo && (
                    <div>
                      <span className="text-slate-500 block">Reference No.</span>
                      <strong className="font-mono text-slate-900">
                        {reviewingEntry.referenceNo}
                      </strong>
                    </div>
                  )}
                  {reviewingEntry.baseAmount && reviewingEntry.appliedPercent && (
                    <div className="col-span-2 pt-2 border-t border-slate-200">
                      <span className="text-slate-500 block">Service Charge Calculation Reference</span>
                      <strong className="text-slate-900">
                        {formatInr(reviewingEntry.baseAmount)} × {reviewingEntry.appliedPercent}%
                        {reviewingEntry.loanReferenceNumber
                          ? ` (Loan Ref: ${reviewingEntry.loanReferenceNumber})`
                          : " (Manual)"}
                      </strong>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500 block">Submitted By (Maker)</span>
                    <strong className="text-slate-900">{reviewingEntry.makerName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Submitted At</span>
                    <strong className="text-slate-900">
                      {new Date(reviewingEntry.requestedAt).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </strong>
                  </div>
                </div>

                {!isPending && (
                  <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Status:</span>
                      <Badge
                        variant={reviewingEntry.status === "APPROVED" ? "success" : "danger"}
                        className="text-[10px] font-bold"
                      >
                        {reviewingEntry.status}
                      </Badge>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Reviewed By (Checker):</span>
                      <strong className="text-slate-900">{reviewingEntry.checkerName || "-"}</strong>
                    </div>
                    {reviewingEntry.reviewedAt && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Reviewed At:</span>
                        <strong className="text-slate-900">
                          {new Date(reviewingEntry.reviewedAt).toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </strong>
                      </div>
                    )}
                    {reviewingEntry.reviewComments && (
                      <div className="pt-1 border-t border-slate-100">
                        <span className="text-slate-500 block mb-0.5">Remarks / Reason:</span>
                        <p className="text-slate-800">{reviewingEntry.reviewComments}</p>
                      </div>
                    )}
                  </div>
                )}

                {isPending && isSelfSubmitted && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      Maker-checker separation: you cannot approve or reject an entry that you submitted.
                    </span>
                  </div>
                )}

                {isPending && canApprove && !isSelfSubmitted && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Checker Remarks / Rejection Reason
                      </label>
                      <textarea
                        value={reviewComments}
                        onChange={(e) => setReviewComments(e.target.value)}
                        rows={2}
                        placeholder="Optional comment for approval, or required reason (min 3 chars) to reject..."
                        className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <Button
                        type="button"
                        disabled={isReviewLoading}
                        onClick={handleApproveEntry}
                        className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {isReviewLoading ? "Posting..." : "Approve & Post to Accounting"}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        disabled={isReviewLoading}
                        onClick={handleRejectEntry}
                        className="text-xs font-bold"
                      >
                        Reject Request
                      </Button>
                    </div>
                  </div>
                )}

                {isPending && !canApprove && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-xs">
                    Waiting for an authorized checker to verify and post this entry to accounting.
                  </div>
                )}

                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReviewingEntry(null);
                      setReviewError(null);
                    }}
                    className="text-xs"
                  >
                    Close
                  </Button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

"use client";

import Decimal from "decimal.js";
import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  CheckCircle2,
  AlertTriangle,
  Receipt,
  User,
  CreditCard,
  Building,
  Phone,
  Calendar,
  Check,
  CheckSquare,
  Square,
  AlertCircle,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableEmptyState,
} from "@/components/ui/Table";
import {
  PrintableReceiptModal,
  PrintableReceiptData,
} from "@/components/collections/PrintableReceiptModal";
import { getTodayBusinessDate } from "@/lib/dates/dates";
import { toDecimal } from "@/lib/money/money";

interface CashAccountItem {
  id: string;
  code: string;
  name: string;
  accountType: string;
}

interface GroupItem {
  id: string;
  name: string;
  code: string;
}

export interface DueLoanItem {
  id: string;
  loanAccountNumber: string;
  principalOutstanding: string;
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    guardianName: string | null;
    phone: string;
    groupId: string | null;
    groupName: string;
    groupIds?: string[];
  };
  scheme: {
    id: string;
    name: string;
    code: string;
  };
  installment: {
    id: string;
    installmentNumber: number;
    dueDate: string;
    latestDueDate?: string;
    overdueCount?: number;
    installmentNumbers?: number[];
    principalDue: string;
    interestDue: string;
    totalDue: string;
    remainingDue: string;
    status: string;
    daysPastDue: number;
  };
}

interface OrgInfo {
  name: string;
  branchName: string;
  gstin: string;
  helpline: string;
}

interface DueCollectionClientProps {
  currentUserId: string;
  loans: DueLoanItem[];
  cashAccounts: CashAccountItem[];
  groups: GroupItem[];
  orgInfo: OrgInfo;
}

export function DueCollectionClient({
  loans: initialLoans,
  cashAccounts,
  groups,
  orgInfo,
}: DueCollectionClientProps) {
  const router = useRouter();
  const todayStr = getTodayBusinessDate();

  const [agingFilter, setAgingFilter] = useState<"ALL" | "1_30" | "31_60" | "61_PLUS">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("ALL");
  const [defaultCashAccountId] = useState(
    cashAccounts.find((c) => c.accountType === "CASH")?.id || cashAccounts[0]?.id || ""
  );

  // Row amounts and modes
  const [rowAmounts, setRowAmounts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const l of initialLoans) {
      map[l.id] = l.installment.remainingDue;
    }
    return map;
  });

  const [rowModes, setRowModes] = useState<Record<string, "CASH" | "UPI" | "NETBANKING">>(() => {
    const map: Record<string, "CASH" | "UPI" | "NETBANKING"> = {};
    for (const l of initialLoans) {
      map[l.id] = "CASH";
    }
    return map;
  });

  // Checkbox selections for bulk collection
  const [selectedLoanIds, setSelectedLoanIds] = useState<Set<string>>(new Set());

  // Sync row amounts when a loan's server remainingDue changes (e.g. after partial collection),
  // without overwriting in-progress edits on unrelated rows.
  const prevServerDueRef = useRef<Record<string, string>>({});
  useEffect(() => {
    const prevServerDue = prevServerDueRef.current;
    const nextServerDue: Record<string, string> = {};
    for (const l of initialLoans) {
      nextServerDue[l.id] = l.installment.remainingDue;
    }

    setRowAmounts((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const l of initialLoans) {
        if (prevServerDue[l.id] !== undefined && prevServerDue[l.id] !== l.installment.remainingDue) {
          next[l.id] = l.installment.remainingDue;
          changed = true;
        } else if (next[l.id] === undefined) {
          next[l.id] = l.installment.remainingDue;
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    prevServerDueRef.current = nextServerDue;
  }, [initialLoans]);

  // Tracking collected loans (full vs partial)
  const [collectedMap, setCollectedMap] = useState<Record<string, { amount: string; receiptNo: string }>>({});
  const [partialCollectedMap, setPartialCollectedMap] = useState<Record<string, { amount: string; remaining: string; receiptNo: string }>>({});
  const [activeReceipt, setActiveReceipt] = useState<PrintableReceiptData | null>(null);
  const [submittingLoanId, setSubmittingLoanId] = useState<string | null>(null);
  const [isBulkCollecting, setIsBulkCollecting] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Filtering loans (strictly previous dates due)
  const filteredLoans = initialLoans.filter((l) => {
    if (l.installment.dueDate >= todayStr) return false;

    // Aging filter
    const dpd = l.installment.daysPastDue;
    let matchesAging = true;
    if (agingFilter === "1_30") {
      matchesAging = dpd >= 1 && dpd <= 30;
    } else if (agingFilter === "31_60") {
      matchesAging = dpd >= 31 && dpd <= 60;
    } else if (agingFilter === "61_PLUS") {
      matchesAging = dpd > 60;
    }

    const matchesGroup =
      selectedGroupId === "ALL" ||
      l.customer.groupId === selectedGroupId ||
      l.customer.groupIds?.includes(selectedGroupId);
    const term = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !term ||
      l.customer.fullName.toLowerCase().includes(term) ||
      l.customer.customerCode.toLowerCase().includes(term) ||
      l.customer.phone.toLowerCase().includes(term) ||
      l.loanAccountNumber.toLowerCase().includes(term);

    return matchesAging && matchesGroup && matchesSearch;
  });

  // Toggle selection
  function toggleSelectLoan(id: string) {
    const next = new Set(selectedLoanIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedLoanIds(next);
  }

  function toggleSelectAll() {
    if (selectedLoanIds.size === filteredLoans.length) {
      setSelectedLoanIds(new Set());
    } else {
      setSelectedLoanIds(new Set(filteredLoans.map((l) => l.id)));
    }
  }

  async function handleCollectSingle(loan: DueLoanItem) {
    const amountStr = rowAmounts[loan.id] || loan.installment.remainingDue;
    let amountDec: Decimal;
    try {
      amountDec = toDecimal(amountStr);
    } catch {
      setErrorMessage(`Please enter a valid collection amount for ${loan.customer.fullName}`);
      return;
    }

    if (amountDec.lte(0)) {
      setErrorMessage(`Please enter a valid collection amount for ${loan.customer.fullName}`);
      return;
    }

    if (!defaultCashAccountId) {
      setErrorMessage("Please select a receiving cash account.");
      return;
    }

    setSubmittingLoanId(loan.id);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const mode = rowModes[loan.id] || "CASH";
      const receiptNo = `REC-DUE-${Date.now().toString().slice(-6)}`;
      const currentDueDec = toDecimal(loan.installment.remainingDue);

      const res = await fetch("/api/collections/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loanAccountId: loan.id,
          cashAccountId: defaultCashAccountId,
          receiptNumber: receiptNo,
          businessDate: todayStr,
          amount: amountDec.toFixed(4),
          paymentMethod: mode === "NETBANKING" ? "BANK_TRANSFER" : mode,
          reference: `DUE_COLLECTION_${todayStr}`,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to record due collection");
      }

      const remainingAfter = Decimal.max(0, currentDueDec.minus(amountDec));
      const isFullCollection = remainingAfter.isZero();

      if (isFullCollection) {
        setCollectedMap((prev) => ({
          ...prev,
          [loan.id]: { amount: amountDec.toFixed(2), receiptNo },
        }));
        setPartialCollectedMap((prev) => {
          const next = { ...prev };
          delete next[loan.id];
          return next;
        });
      } else {
        setPartialCollectedMap((prev) => ({
          ...prev,
          [loan.id]: {
            amount: amountDec.toFixed(2),
            remaining: remainingAfter.toFixed(2),
            receiptNo,
          },
        }));
        setRowAmounts((prev) => ({
          ...prev,
          [loan.id]: remainingAfter.toFixed(2),
        }));
      }

      // Deselect if in selection
      setSelectedLoanIds((prev) => {
        const next = new Set(prev);
        next.delete(loan.id);
        return next;
      });

      const now = new Date();
      const timeStr = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
      const alloc = data.result?.allocations?.[0];
      const principalRepaid = alloc?.principalAmount
        ? toDecimal(alloc.principalAmount).toFixed(2)
        : amountDec.toFixed(2);
      const interestRepaid = alloc?.interestAmount
        ? toDecimal(alloc.interestAmount).toFixed(2)
        : "0.00";

      setActiveReceipt({
        receiptNo,
        dateTime: `${todayStr} ${timeStr}`,
        orgName: orgInfo.name,
        branchName: orgInfo.branchName,
        gstin: orgInfo.gstin,
        helpline: orgInfo.helpline,
        memberName: loan.customer.fullName,
        memberId: loan.customer.customerCode,
        loanNo: loan.loanAccountNumber,
        loanId: loan.id.slice(0, 8).toUpperCase(),
        paymentMode: mode,
        amountReceived: amountDec.toFixed(2),
        principalRepaid,
        interestRepaid,
      });

      setSuccessMessage(
        isFullCollection
          ? `Full due collection of ₹${amountDec.toNumber().toLocaleString("en-IN", { minimumFractionDigits: 2 })} recorded for ${loan.customer.fullName}`
          : `Partial collection of ₹${amountDec.toNumber().toLocaleString("en-IN", { minimumFractionDigits: 2 })} recorded for ${loan.customer.fullName}. Remaining overdue: ₹${remainingAfter.toNumber().toLocaleString("en-IN", { minimumFractionDigits: 2 })}`
      );
      router.refresh();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Error collecting due");
    } finally {
      setSubmittingLoanId(null);
    }
  }

  async function handleBulkCollect() {
    if (selectedLoanIds.size === 0) return;
    if (!defaultCashAccountId) {
      setErrorMessage("Please select a receiving cash account.");
      return;
    }

    const loansToCollect = initialLoans.filter((l) => selectedLoanIds.has(l.id));
    setIsBulkCollecting(true);
    setBulkProgress({ current: 0, total: loansToCollect.length });
    setErrorMessage("");
    setSuccessMessage("");

    let successCount = 0;
    let totalCollectedDec = new Decimal(0);

    for (let i = 0; i < loansToCollect.length; i++) {
      const loan = loansToCollect[i];
      let amountDec: Decimal;
      try {
        amountDec = toDecimal(rowAmounts[loan.id] || loan.installment.remainingDue);
      } catch {
        continue;
      }
      if (amountDec.lte(0)) continue;

      const mode = rowModes[loan.id] || "CASH";
      const receiptNo = `REC-BULK-${Date.now().toString().slice(-6)}-${i + 1}`;
      const currentDueDec = toDecimal(loan.installment.remainingDue);

      setBulkProgress({ current: i + 1, total: loansToCollect.length });

      try {
        const res = await fetch("/api/collections/receipts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            loanAccountId: loan.id,
            cashAccountId: defaultCashAccountId,
            receiptNumber: receiptNo,
            businessDate: todayStr,
            amount: amountDec.toFixed(4),
            paymentMethod: mode === "NETBANKING" ? "BANK_TRANSFER" : mode,
            reference: `BULK_DUE_COLLECTION_${todayStr}`,
          }),
        });

        if (res.ok) {
          successCount++;
          totalCollectedDec = totalCollectedDec.plus(amountDec);
          const remainingAfter = Decimal.max(0, currentDueDec.minus(amountDec));
          if (remainingAfter.isZero()) {
            setCollectedMap((prev) => ({
              ...prev,
              [loan.id]: { amount: amountDec.toFixed(2), receiptNo },
            }));
          } else {
            setPartialCollectedMap((prev) => ({
              ...prev,
              [loan.id]: {
                amount: amountDec.toFixed(2),
                remaining: remainingAfter.toFixed(2),
                receiptNo,
              },
            }));
            setRowAmounts((prev) => ({
              ...prev,
              [loan.id]: remainingAfter.toFixed(2),
            }));
          }
        }
      } catch (err) {
        console.error("Bulk collect error on loan", loan.id, err);
      }
    }

    setIsBulkCollecting(false);
    setBulkProgress(null);
    setSelectedLoanIds(new Set());
    setSuccessMessage(
      `Successfully processed ${successCount} of ${loansToCollect.length} collections (Total: ₹${totalCollectedDec.toNumber().toLocaleString("en-IN", { minimumFractionDigits: 2 })})`
    );
    router.refresh();
  }

  const previousDateLoans = initialLoans.filter((l) => l.installment.dueDate < todayStr);

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* Notifications */}
      {successMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-lg text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button onClick={() => setSuccessMessage("")} className="text-emerald-500 hover:text-emerald-700 font-bold">×</button>
        </div>
      )}

      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-lg text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button onClick={() => setErrorMessage("")} className="text-rose-500 hover:text-rose-700 font-bold">×</button>
        </div>
      )}

      {/* Aging Category Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setAgingFilter("ALL")}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            agingFilter === "ALL" ? "bg-slate-900 text-white shadow-xs" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          All Overdue ({previousDateLoans.length})
        </button>
        <button
          onClick={() => setAgingFilter("1_30")}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            agingFilter === "1_30" ? "bg-rose-600 text-white shadow-xs" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          Overdue 1-30 Days ({previousDateLoans.filter((l) => l.installment.daysPastDue >= 1 && l.installment.daysPastDue <= 30).length})
        </button>
        <button
          onClick={() => setAgingFilter("31_60")}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            agingFilter === "31_60" ? "bg-rose-700 text-white shadow-xs" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          Overdue 31-60 Days ({previousDateLoans.filter((l) => l.installment.daysPastDue >= 31 && l.installment.daysPastDue <= 60).length})
        </button>
        <button
          onClick={() => setAgingFilter("61_PLUS")}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            agingFilter === "61_PLUS" ? "bg-red-800 text-white shadow-xs" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          Overdue 61+ Days ({previousDateLoans.filter((l) => l.installment.daysPastDue > 60).length})
        </button>
      </div>

      {/* Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative min-w-[260px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search borrower name, customer code, phone, or loan #..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="w-48">
            <select
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
            >
              <option value="ALL">All Centers & Groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedLoanIds.size > 0 && (
          <Button
            size="sm"
            disabled={isBulkCollecting}
            onClick={handleBulkCollect}
            className="bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shadow-sm shrink-0"
          >
            {isBulkCollecting
              ? `Processing (${bulkProgress?.current}/${bulkProgress?.total})...`
              : `Collect Selected (${selectedLoanIds.size})`}
          </Button>
        )}
      </div>

      {/* Due Collection Table */}
      <Card className="bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <div className="flex items-center gap-3">
            <button
              onClick={toggleSelectAll}
              className="flex items-center gap-1.5 text-slate-700 hover:text-slate-900 font-semibold"
            >
              {selectedLoanIds.size === filteredLoans.length && filteredLoans.length > 0 ? (
                <CheckSquare className="h-4 w-4 text-blue-600" />
              ) : (
                <Square className="h-4 w-4 text-slate-400" />
              )}
              <span>Select All ({filteredLoans.length})</span>
            </button>
            <span className="text-slate-300">|</span>
            <span>{selectedLoanIds.size} Selected</span>
          </div>

          <span className="text-[11px] text-slate-500">
            Total Dues: ₹
            {filteredLoans
              .reduce((sum, l) => sum.plus(toDecimal(l.installment.remainingDue)), new Decimal(0))
              .toNumber()
              .toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </span>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">Select</TableHead>
              <TableHead>Borrower & Code</TableHead>
              <TableHead>Center / Group</TableHead>
              <TableHead>Loan Account</TableHead>
              <TableHead>Due Date</TableHead>
              <TableHead>Arrears Status</TableHead>
              <TableHead>Total Due (₹)</TableHead>
              <TableHead className="w-32">Collect (₹)</TableHead>
              <TableHead className="w-28">Mode</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredLoans.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="p-0">
                  <TableEmptyState message="No previous-date overdue installments found matching the selected filters." />
                </TableCell>
              </TableRow>
            ) : (
              filteredLoans.map((loan) => {
                const isSelected = selectedLoanIds.has(loan.id);
                const collected = collectedMap[loan.id];
                const dpd = loan.installment.daysPastDue;

                return (
                  <TableRow
                    key={loan.id}
                    className={
                      collected
                        ? "bg-emerald-50/50"
                        : isSelected
                        ? "bg-blue-50/40"
                        : undefined
                    }
                  >
                    <TableCell>
                      {collected ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleSelectLoan(loan.id)}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4 text-blue-600" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold text-slate-900">{loan.customer.fullName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {loan.customer.customerCode} • {loan.customer.phone}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="text-xs text-slate-700 font-medium">
                        {loan.customer.groupName || "Independent"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="font-mono text-xs font-bold text-slate-900">
                        {loan.loanAccountNumber}
                      </div>
                      <div className="text-[10px] text-slate-400">{loan.scheme.name}</div>
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-medium text-slate-800">
                        {new Date(loan.installment.dueDate).toLocaleDateString("en-IN")}
                        {(loan.installment.overdueCount || 1) > 1 && loan.installment.latestDueDate
                          ? ` – ${new Date(loan.installment.latestDueDate).toLocaleDateString("en-IN")}`
                          : ""}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {(loan.installment.overdueCount || 1) > 1
                          ? `${loan.installment.overdueCount} overdue installments${
                              loan.installment.installmentNumbers?.length
                                ? ` (#${loan.installment.installmentNumbers[0]}–#${
                                    loan.installment.installmentNumbers[
                                      loan.installment.installmentNumbers.length - 1
                                    ]
                                  })`
                                : ""
                            }`
                          : `Installment #${loan.installment.installmentNumber}`}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="danger" className="text-[10px]">
                        {dpd} Days Overdue
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs font-bold text-slate-900">
                      ₹{toDecimal(loan.installment.remainingDue).toNumber().toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      {partialCollectedMap[loan.id] && !collected && (
                        <div className="text-[10px] font-medium text-amber-700 mt-0.5">
                          Partial paid: ₹{toDecimal(partialCollectedMap[loan.id]!.amount).toNumber().toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      {collected ? (
                        <span className="font-bold text-emerald-700 text-xs">
                          ₹{parseFloat(collected.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </span>
                      ) : (
                        <input
                          type="number"
                          step="0.01"
                          min="1"
                          value={rowAmounts[loan.id] || ""}
                          onChange={(e) =>
                            setRowAmounts({ ...rowAmounts, [loan.id]: e.target.value })
                          }
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      {collected ? (
                        <span className="text-xs text-slate-600 font-semibold">
                          {rowModes[loan.id] || "CASH"}
                        </span>
                      ) : (
                        <select
                          value={rowModes[loan.id] || "CASH"}
                          onChange={(e) =>
                            setRowModes({
                              ...rowModes,
                              [loan.id]: e.target.value as "CASH" | "UPI" | "NETBANKING",
                            })
                          }
                          className="w-full text-xs px-2 py-1.5 border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
                        >
                          <option value="CASH">Cash</option>
                          <option value="UPI">UPI</option>
                          <option value="NETBANKING">Netbanking</option>
                        </select>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {collected ? (
                        <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-bold bg-emerald-100/60 px-2.5 py-1 rounded-lg">
                          <Check className="h-3.5 w-3.5" />
                          <span>Collected</span>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          disabled={submittingLoanId === loan.id || isBulkCollecting}
                          onClick={() => handleCollectSingle(loan)}
                          className="bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow-xs"
                        >
                          {submittingLoanId === loan.id ? "Posting..." : "Collect"}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Printable Receipt Modal */}
      <PrintableReceiptModal
        receipt={activeReceipt}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
}

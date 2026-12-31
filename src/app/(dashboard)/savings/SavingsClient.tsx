"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  PiggyBank,
  PlusCircle,
  ArrowDownRight,
  ArrowUpRight,
  Search,
  Filter,
  Percent,
  RotateCcw,
  Eye,
  CheckCircle2,
  AlertTriangle,
  X,
  CreditCard,
  Building,
  User,
  Clock,
  FileText,
  Check,
  ExternalLink,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DocumentUploader } from "@/components/ui/DocumentUploader";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableEmptyState,
} from "@/components/ui/Table";

interface CustomerItem {
  id: string;
  customerCode: string;
  fullName: string;
  phone: string;
}

interface CashAccountItem {
  id: string;
  code: string;
  name: string;
  accountType: string;
  balance: string;
}

interface SavingsTransactionItem {
  id: string;
  type: string;
  amount: string;
  balanceAfter: string;
  businessDate: string;
  transactionRef: string;
  status: string;
  note: string | null;
  isReversed: boolean;
  reversalReason: string | null;
  createdAt: string;
  cashAccount?: { name: string; code: string } | null;
}

interface InterestPostingItem {
  id: string;
  accrualPeriod: string;
  calculationDate: string;
  interestAmount: string;
  rateApplied: string;
  balanceBasis: string;
  status: string;
  createdAt: string;
}

interface SavingsAccountItem {
  id: string;
  accountNumber: string;
  productName: string;
  balance: string;
  minBalance: string;
  interestRate: string;
  status: string;
  createdAt: string;
  customer: CustomerItem;
  documents?: Array<{
    id: string;
    fileName: string;
    storagePath: string;
    mimeType: string;
    fileSize: number;
    createdAt?: string;
  }>;
  transactions?: SavingsTransactionItem[];
  interestPostings?: InterestPostingItem[];
  _count?: { transactions: number };
}

interface PendingSavingsAccountItem extends SavingsAccountItem {
  makerId?: string | null;
  makerName?: string;
  initialDepositAmount?: string | null;
}

interface PendingSavingsTransactionItem extends SavingsTransactionItem {
  makerId?: string | null;
  makerName?: string;
  account: {
    id: string;
    accountNumber: string;
    productName: string;
    balance: string;
    customer: CustomerItem;
  };
}

interface SavingsClientProps {
  summary: {
    totalSavingsBalance: string;
    totalAccounts: number;
    activeAccounts: number;
    totalInterestPaid: string;
    interestRunsCount: number;
  };
  accounts: SavingsAccountItem[];
  customers: CustomerItem[];
  cashAccounts: CashAccountItem[];
  currentUserRole: string;
  currentUserId?: string;
  isAdmin?: boolean;
  canVerifyDeposits?: boolean;
  canApproveWithdrawals?: boolean;
  pendingApprovals?: {
    pendingAccounts: PendingSavingsAccountItem[];
    pendingTransactions: PendingSavingsTransactionItem[];
  };
}

export function SavingsClient({
  summary,
  accounts,
  customers,
  cashAccounts,
  currentUserId,
  isAdmin = false,
  canVerifyDeposits = false,
  canApproveWithdrawals = false,
  pendingApprovals = { pendingAccounts: [], pendingTransactions: [] },
}: SavingsClientProps) {
  const router = useRouter();

  // Filter and search
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Modals state
  const [isOpenModal, setIsOpenModal] = useState(false);
  const [isDepositModal, setIsDepositModal] = useState(false);
  const [isWithdrawModal, setIsWithdrawModal] = useState(false);
  const [isInterestModal, setIsInterestModal] = useState(false);
  const [isStatementModal, setIsStatementModal] = useState(false);
  const [isReverseModal, setIsReverseModal] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<{
    kind: "account" | "transaction";
    id: string;
    label: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  // Selected account/transaction state
  const [selectedAccount, setSelectedAccount] = useState<SavingsAccountItem | null>(null);
  const [selectedTransaction, setSelectedTransaction] = useState<SavingsTransactionItem | null>(null);
  const [detailedAccount, setDetailedAccount] = useState<SavingsAccountItem | null>(null);

  // Track customers who already have a non-rejected savings account (one account per customer)
  const existingAccountByCustomerId = new Map(
    accounts
      .filter((acc) => acc.status !== "REJECTED")
      .map((acc) => [acc.customer.id, acc.accountNumber])
  );
  const firstEligibleCustomerId =
    customers.find((c) => !existingAccountByCustomerId.has(c.id))?.id || "";

  // Form states
  const [openForm, setOpenForm] = useState({
    customerId: firstEligibleCustomerId,
    accountNumber: `SV-${Date.now().toString().slice(-6)}`,
    productName: "Member General Savings",
    interestRate: "4.0000",
    initialDepositAmount: "",
    initialDepositCashAccountId: cashAccounts[0]?.id || "",
  });
  const [openFiles, setOpenFiles] = useState<File[]>([]);
  const [openFormError, setOpenFormError] = useState<string | null>(null);

  const [depositForm, setDepositForm] = useState({
    accountId: "",
    amount: "",
    businessDate: new Date().toISOString().slice(0, 10),
    transactionRef: `DEP-${Date.now().toString().slice(-6)}`,
    cashAccountId: cashAccounts[0]?.id || "",
    note: "",
  });

  const [withdrawForm, setWithdrawForm] = useState({
    accountId: "",
    amount: "",
    businessDate: new Date().toISOString().slice(0, 10),
    transactionRef: `WD-${Date.now().toString().slice(-6)}`,
    cashAccountId: cashAccounts[0]?.id || "",
    note: "",
  });

  const [interestForm, setInterestForm] = useState({
    accountId: "",
    accrualPeriod: new Date().toISOString().slice(0, 7), // YYYY-MM
    calculationDate: new Date().toISOString().slice(0, 10),
    daysCount: 30,
  });

  const [reversalReason, setReversalReason] = useState("");

  // Processing & message state
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const filteredAccounts = accounts.filter((acc) => {
    const matchesSearch =
      acc.accountNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      acc.customer.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      acc.customer.customerCode.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === "ALL" || acc.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const loadAccountDetails = async (accountId: string) => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const res = await fetch(`/api/savings/accounts/${accountId}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to load account details");
      }
      setDetailedAccount(data);
      setIsStatementModal(true);
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setOpenFormError(null);

    if (!openForm.customerId) {
      setOpenFormError("Please select an eligible customer without an existing savings account.");
      return;
    }

    const existingAccNumber = existingAccountByCustomerId.get(openForm.customerId);
    if (existingAccNumber) {
      setOpenFormError(
        `This customer already has a savings account (${existingAccNumber}). Only one savings account is allowed per customer.`
      );
      return;
    }

    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append("customerId", openForm.customerId);
      formData.append("accountNumber", openForm.accountNumber);
      formData.append("productName", openForm.productName);
      formData.append("minBalance", "0.0000");
      formData.append("interestRate", openForm.interestRate);
      formData.append("requireApproval", "true");
      if (openForm.initialDepositAmount && Number(openForm.initialDepositAmount) > 0) {
        formData.append("initialDepositAmount", openForm.initialDepositAmount);
      }
      for (const f of openFiles) {
        formData.append("documents", f);
      }

      const res = await fetch("/api/savings/accounts", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to submit savings account");
      }
      setSuccessMsg(
        `Account ${data.accountNumber} submitted for checker approval with attached documents.`
      );
      setOpenFiles([]);
      setOpenFormError(null);
      setIsOpenModal(false);
      router.refresh();
    } catch (err: unknown) {
      const msg = (err as Error).message;
      setOpenFormError(msg);
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`/api/savings/accounts/${depositForm.accountId}/deposit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...depositForm,
          cashAccountId: undefined,
          note: depositForm.note.trim() || undefined,
          requireApproval: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to submit deposit");
      }
      setSuccessMsg(`Deposit of ₹${data.amount} submitted for checker approval!`);
      setIsDepositModal(false);
      router.refresh();
      if (detailedAccount && detailedAccount.id === depositForm.accountId) {
        loadAccountDetails(depositForm.accountId);
      }
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`/api/savings/accounts/${withdrawForm.accountId}/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...withdrawForm,
          cashAccountId: undefined,
          note: withdrawForm.note.trim() || undefined,
          requireApproval: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to submit withdrawal");
      }
      setSuccessMsg(`Withdrawal of ₹${data.amount} submitted for checker approval!`);
      setIsWithdrawModal(false);
      router.refresh();
      if (detailedAccount && detailedAccount.id === withdrawForm.accountId) {
        loadAccountDetails(withdrawForm.accountId);
      }
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApproveAccount = async (accountId: string, accountNumber: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/savings/accounts/${accountId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Verified account details and documents" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to approve savings account");
      }
      setSuccessMsg(`Savings account ${accountNumber} approved and activated!`);
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApproveTransaction = async (txId: string, txType: string, amount: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/savings/transactions/${txId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: `Verified and approved ${txType.toLowerCase()}` }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || `Failed to approve ${txType.toLowerCase()}`);
      }
      setSuccessMsg(
        `${txType === "DEPOSIT" ? "Deposit" : "Withdrawal"} of ₹${Number(amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })} approved and posted to accounting!`
      );
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 3) {
      setRejectError("Please provide a rejection reason (at least 3 characters).");
      return;
    }
    setIsLoading(true);
    setRejectError(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const endpoint =
        rejectTarget.kind === "account"
          ? `/api/savings/accounts/${rejectTarget.id}/reject`
          : `/api/savings/transactions/${rejectTarget.id}/reject`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to reject request");
      }
      setSuccessMsg(`${rejectTarget.label} rejected.`);
      setRejectTarget(null);
      setRejectReason("");
      router.refresh();
    } catch (err: unknown) {
      setRejectError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePostInterest = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`/api/savings/accounts/${interestForm.accountId}/interest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accrualPeriod: interestForm.accrualPeriod,
          calculationDate: interestForm.calculationDate,
          daysCount: Number(interestForm.daysCount),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to post savings interest");
      }
      setSuccessMsg(`Interest of ₹${data.interestAmount} successfully credited for ${data.accrualPeriod}!`);
      setIsInterestModal(false);
      router.refresh();
      if (detailedAccount && detailedAccount.id === interestForm.accountId) {
        loadAccountDetails(interestForm.accountId);
      }
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleReverseTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTransaction) return;
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`/api/savings/transactions/${selectedTransaction.id}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reversalReason }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to reverse transaction");
      }
      setSuccessMsg(`Transaction ${selectedTransaction.transactionRef} reversed successfully.`);
      setIsReverseModal(false);
      setReversalReason("");
      router.refresh();
      if (detailedAccount) {
        loadAccountDetails(detailedAccount.id);
      }
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header and Top Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Savings Management</h1>
          <p className="text-sm text-slate-500 mt-1">
            Member liquid savings, atomic deposit and withdrawal ledger postings, and periodic interest runs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => {
              setOpenForm({
                customerId: firstEligibleCustomerId,
                accountNumber: `SV-${Date.now().toString().slice(-6)}`,
                productName: "Member General Savings",
                interestRate: "4.0000",
                initialDepositAmount: "",
                initialDepositCashAccountId: cashAccounts[0]?.id || "",
              });
              setOpenFormError(null);
              setIsOpenModal(true);
            }}
            className="flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Open Account</span>
          </Button>
        </div>
      </div>

      {/* Global Alerts */}
      {errorMsg && (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span className="text-sm font-medium">{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="text-sm font-medium">{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-500 hover:text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-5 flex items-center gap-4">
            <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
              <PiggyBank className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Savings Liability</p>
              <h3 className="text-xl font-bold text-slate-900 mt-0.5">₹{Number(summary.totalSavingsBalance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
              <p className="text-xs text-slate-400 mt-0.5">Dr GL 2001 Member Savings</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center gap-4">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Active Accounts</p>
              <h3 className="text-xl font-bold text-slate-900 mt-0.5">{summary.activeAccounts}</h3>
              <p className="text-xs text-slate-400 mt-0.5">Out of {summary.totalAccounts} total</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center gap-4">
            <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
              <Percent className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Interest Accrued</p>
              <h3 className="text-xl font-bold text-slate-900 mt-0.5">₹{Number(summary.totalInterestPaid).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{summary.interestRunsCount} interest cycles</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pending Checker Approvals Queue */}
      {(pendingApprovals.pendingAccounts.length > 0 ||
        pendingApprovals.pendingTransactions.length > 0) && (
        <Card className="border-amber-300 bg-amber-50/30">
          <CardHeader className="p-5 border-b border-amber-200/80">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-amber-950 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-600" />
                  Pending Checker Approvals (
                  {pendingApprovals.pendingAccounts.length +
                    pendingApprovals.pendingTransactions.length}
                  )
                </CardTitle>
                <CardDescription className="text-xs text-amber-800/80 mt-0.5">
                  Review submitted savings accounts, attached documents, deposits, and withdrawals before recording to accounting.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-amber-200/70">
            {pendingApprovals.pendingAccounts.length > 0 && (
              <div>
                <div className="px-5 py-2.5 bg-amber-100/60 text-xs font-bold uppercase tracking-wider text-amber-900">
                  New Savings Account Requests ({pendingApprovals.pendingAccounts.length})
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account #</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Product / Rate</TableHead>
                      <TableHead className="text-right">Initial Deposit</TableHead>
                      <TableHead>Documents</TableHead>
                      <TableHead>Submitted By</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendingApprovals.pendingAccounts.map((acc) => {
                      const isOwnSubmission =
                        !!acc.makerId && acc.makerId === currentUserId && !isAdmin;
                      const canAct =
                        (isAdmin || canVerifyDeposits || canApproveWithdrawals) &&
                        !isOwnSubmission;

                      return (
                        <TableRow key={acc.id}>
                          <TableCell className="font-mono text-xs font-semibold text-blue-600">
                            {acc.accountNumber}
                          </TableCell>
                          <TableCell>
                            <Link
                              href={`/customers/${acc.customer.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-800 hover:underline text-xs"
                            >
                              {acc.customer.fullName}
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                            <div className="text-[11px] text-slate-400">
                              {acc.customer.customerCode}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-slate-700">
                            <div>{acc.productName}</div>
                            <div className="text-[11px] text-emerald-600 font-mono">
                              {acc.interestRate}% p.a.
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold text-slate-800">
                            {acc.initialDepositAmount && Number(acc.initialDepositAmount) > 0
                              ? `₹${Number(acc.initialDepositAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`
                              : "—"}
                          </TableCell>
                          <TableCell>
                            {acc.documents && acc.documents.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {acc.documents.map((doc) => (
                                  <a
                                    key={doc.id}
                                    href={`/api/savings/accounts/${acc.id}/documents/${doc.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-[11px] font-medium"
                                  >
                                    <FileText className="w-3 h-3" />
                                    <span className="max-w-[120px] truncate">{doc.fileName}</span>
                                  </a>
                                ))}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">No documents</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-slate-600">
                            {acc.makerName || "Staff"}
                          </TableCell>
                          <TableCell className="text-right">
                            {canAct ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={isLoading}
                                  onClick={() => handleApproveAccount(acc.id, acc.accountNumber)}
                                  className="h-7 px-2 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                >
                                  <Check className="w-3.5 h-3.5 mr-1" />
                                  Approve
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={isLoading}
                                  onClick={() => {
                                    setRejectTarget({
                                      kind: "account",
                                      id: acc.id,
                                      label: `Savings account ${acc.accountNumber}`,
                                    });
                                    setRejectReason("");
                                    setRejectError(null);
                                  }}
                                  className="h-7 px-2 text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
                                >
                                  <X className="w-3.5 h-3.5 mr-1" />
                                  Reject
                                </Button>
                              </div>
                            ) : (
                              <Badge variant="warning" className="text-[10px]">
                                {isOwnSubmission ? "Awaiting Checker" : "View Only"}
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {pendingApprovals.pendingTransactions.length > 0 && (
              <div>
                <div className="px-5 py-2.5 bg-amber-100/60 text-xs font-bold uppercase tracking-wider text-amber-900">
                  Pending Deposit &amp; Withdrawal Requests (
                  {pendingApprovals.pendingTransactions.length})
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>Ref #</TableHead>
                      <TableHead>Account #</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Date / Note</TableHead>
                      <TableHead>Submitted By</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendingApprovals.pendingTransactions.map((tx) => {
                      const isOwnSubmission =
                        !!tx.makerId && tx.makerId === currentUserId && !isAdmin;
                      const hasRolePermission =
                        tx.type === "WITHDRAWAL"
                          ? isAdmin || canApproveWithdrawals
                          : isAdmin || canVerifyDeposits;
                      const canAct = hasRolePermission && !isOwnSubmission;

                      return (
                        <TableRow key={tx.id}>
                          <TableCell>
                            <Badge variant={tx.type === "DEPOSIT" ? "success" : "danger"}>
                              {tx.type}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-slate-700">
                            {tx.transactionRef}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold text-blue-600">
                            {tx.account.accountNumber}
                          </TableCell>
                          <TableCell>
                            <Link
                              href={`/customers/${tx.account.customer.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-800 hover:underline text-xs"
                            >
                              {tx.account.customer.fullName}
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                            <div className="text-[11px] text-slate-400">
                              {tx.account.customer.customerCode}
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-bold text-slate-900">
                            ₹{Number(tx.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </TableCell>
                          <TableCell className="text-xs text-slate-600">
                            <div className="font-mono text-[11px]">{tx.businessDate}</div>
                            {tx.note && (
                              <div className="text-[11px] text-slate-400 truncate max-w-[160px]">
                                {tx.note}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-slate-600">
                            {tx.makerName || "Staff"}
                          </TableCell>
                          <TableCell className="text-right">
                            {canAct ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={isLoading}
                                  onClick={() =>
                                    handleApproveTransaction(tx.id, tx.type, tx.amount)
                                  }
                                  className="h-7 px-2 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                >
                                  <Check className="w-3.5 h-3.5 mr-1" />
                                  Approve &amp; Post
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={isLoading}
                                  onClick={() => {
                                    setRejectTarget({
                                      kind: "transaction",
                                      id: tx.id,
                                      label: `${tx.type === "DEPOSIT" ? "Deposit" : "Withdrawal"} ${tx.transactionRef}`,
                                    });
                                    setRejectReason("");
                                    setRejectError(null);
                                  }}
                                  className="h-7 px-2 text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
                                >
                                  <X className="w-3.5 h-3.5 mr-1" />
                                  Reject
                                </Button>
                              </div>
                            ) : (
                              <Badge variant="warning" className="text-[10px]">
                                {isOwnSubmission ? "Awaiting Checker" : "View Only"}
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Main Table Card */}
      <Card>
        <CardHeader className="p-5 border-b border-slate-200">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-lg font-bold text-slate-900">Member Savings Accounts</CardTitle>
              <CardDescription className="text-xs text-slate-500 mt-0.5">
                Real-time ledger balances and transaction access
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search account or member..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 w-52"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="py-1.5 px-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs text-slate-700"
                >
                  <option value="ALL">All Status</option>
                  <option value="ACTIVE">Active</option>
                  <option value="PENDING_APPROVAL">Pending Approval</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account #</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="text-right">Min Balance</TableHead>
                <TableHead className="text-right">Rate %</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredAccounts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="p-0">
                    <TableEmptyState message="No savings accounts found. Open a new savings account to get started." />
                  </TableCell>
                </TableRow>
              ) : (
                filteredAccounts.map((account) => (
                  <TableRow key={account.id}>
                    <TableCell className="font-mono text-xs font-semibold text-blue-600">
                      {account.accountNumber}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/customers/${account.customer.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-800 hover:underline text-xs"
                      >
                        {account.customer.fullName}
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                      <div className="text-[11px] text-slate-400">{account.customer.customerCode}</div>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">{account.productName}</TableCell>
                    <TableCell className="text-right font-mono text-xs font-bold text-slate-900">
                      ₹{Number(account.balance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-slate-500">
                      ₹{Number(account.minBalance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-emerald-600 font-medium">
                      {account.interestRate}%
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          account.status === "ACTIVE"
                            ? "success"
                            : account.status === "PENDING_APPROVAL"
                            ? "warning"
                            : account.status === "REJECTED"
                            ? "danger"
                            : "neutral"
                        }
                      >
                        {account.status === "PENDING_APPROVAL" ? "PENDING APPROVAL" : account.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => loadAccountDetails(account.id)}
                          className="h-7 px-2 text-xs text-blue-600 hover:text-blue-800"
                          title="View Statement & Documents"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          Statement
                        </Button>
                        {account.status === "ACTIVE" && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedAccount(account);
                                setDepositForm({
                                  accountId: account.id,
                                  amount: "",
                                  businessDate: new Date().toISOString().slice(0, 10),
                                  transactionRef: `DEP-${Date.now().toString().slice(-6)}`,
                                  cashAccountId: cashAccounts[0]?.id || "",
                                  note: "",
                                });
                                setIsDepositModal(true);
                              }}
                              className="h-7 px-2 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                              title="Submit Deposit for Checker Approval"
                            >
                              <ArrowDownRight className="w-3.5 h-3.5 mr-1" />
                              Deposit
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedAccount(account);
                                setWithdrawForm({
                                  accountId: account.id,
                                  amount: "",
                                  businessDate: new Date().toISOString().slice(0, 10),
                                  transactionRef: `WD-${Date.now().toString().slice(-6)}`,
                                  cashAccountId: cashAccounts[0]?.id || "",
                                  note: "",
                                });
                                setIsWithdrawModal(true);
                              }}
                              className="h-7 px-2 text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
                              title="Submit Withdrawal for Checker Approval"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5 mr-1" />
                              Withdraw
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedAccount(account);
                                setInterestForm({
                                  accountId: account.id,
                                  accrualPeriod: new Date().toISOString().slice(0, 7),
                                  calculationDate: new Date().toISOString().slice(0, 10),
                                  daysCount: 30,
                                });
                                setIsInterestModal(true);
                              }}
                              className="h-7 px-2 text-xs border-amber-300 text-amber-700 hover:bg-amber-50"
                              title="Post Periodic Interest"
                            >
                              <Percent className="w-3.5 h-3.5 mr-1" />
                              Interest
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Modal: Open Savings Account */}
      {isOpenModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Open Member Savings Account</h3>
                <p className="text-xs text-slate-500">Configure parameters and assign to member</p>
              </div>
              <button
                onClick={() => {
                  setIsOpenModal(false);
                  setOpenFiles([]);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleOpenAccount} className="p-5 space-y-4">
              {openFormError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium"
                >
                  {openFormError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Select Customer</label>
                <select
                  value={openForm.customerId}
                  onChange={(e) => {
                    setOpenForm({ ...openForm, customerId: e.target.value });
                    if (openFormError) setOpenFormError(null);
                  }}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                >
                  <option value="">Select eligible customer...</option>
                  {customers.map((c) => {
                    const existingAcc = existingAccountByCustomerId.get(c.id);
                    return (
                      <option key={c.id} value={c.id} disabled={Boolean(existingAcc)}>
                        {c.fullName} ({c.customerCode}) - {c.phone}
                        {existingAcc ? ` — Already has ${existingAcc}` : ""}
                      </option>
                    );
                  })}
                </select>
                {!firstEligibleCustomerId && customers.length > 0 && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    All listed customers already have a savings account (limit: one per customer).
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Account Number</label>
                <input
                  type="text"
                  value={openForm.accountNumber}
                  onChange={(e) => setOpenForm({ ...openForm, accountNumber: e.target.value })}
                  className="w-full text-xs p-2 font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name</label>
                <input
                  type="text"
                  value={openForm.productName}
                  onChange={(e) => setOpenForm({ ...openForm, productName: e.target.value })}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Initial Deposit (₹) <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={openForm.initialDepositAmount}
                    onChange={(e) => setOpenForm({ ...openForm, initialDepositAmount: e.target.value })}
                    className="w-full text-xs p-2 font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Annual Interest Rate (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={openForm.interestRate}
                    onChange={(e) => setOpenForm({ ...openForm, interestRate: e.target.value })}
                    className="w-full text-xs p-2 font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
              </div>

              {/* Document Attachments */}
              <div className="pt-2 border-t border-slate-200">
                <DocumentUploader
                  files={openFiles}
                  onChange={setOpenFiles}
                  label="Attach Account Opening & Supporting Documents"
                  helperText="Accepted formats: Images (JPG, PNG, WEBP), PDF, DOC, DOCX. Max 400kb per document."
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setIsOpenModal(false);
                    setOpenFiles([]);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" isLoading={isLoading} disabled={!firstEligibleCustomerId}>
                  Create Account
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Deposit */}
      {isDepositModal && selectedAccount && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-emerald-50/50">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Deposit to Savings</h3>
                <p className="text-xs text-slate-500">
                  {selectedAccount.accountNumber} ({selectedAccount.customer.fullName})
                </p>
              </div>
              <button onClick={() => setIsDepositModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleDeposit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Deposit Amount (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  placeholder="e.g. 5000"
                  value={depositForm.amount}
                  onChange={(e) => setDepositForm({ ...depositForm, amount: e.target.value })}
                  className="w-full text-base font-bold font-mono p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 text-emerald-800"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Deposit Date (Business Date)</label>
                <input
                  type="date"
                  value={depositForm.businessDate}
                  onChange={(e) => setDepositForm({ ...depositForm, businessDate: e.target.value })}
                  className="w-full text-xs font-mono p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
                <p className="text-[11px] text-slate-400 mt-1">Select a past date to record a backdated deposit.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Receipt / Ref Number</label>
                <input
                  type="text"
                  value={depositForm.transactionRef}
                  onChange={(e) => setDepositForm({ ...depositForm, transactionRef: e.target.value })}
                  className="w-full text-xs font-mono p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Note (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Monthly voluntary member contribution"
                  value={depositForm.note}
                  onChange={(e) => setDepositForm({ ...depositForm, note: e.target.value })}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setIsDepositModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="bg-emerald-600 hover:bg-emerald-700" isLoading={isLoading}>
                  Post Deposit
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Withdraw */}
      {isWithdrawModal && selectedAccount && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-rose-50/50">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Withdraw from Savings</h3>
                <p className="text-xs text-slate-500">
                  {selectedAccount.accountNumber} ({selectedAccount.customer.fullName})
                </p>
              </div>
              <button onClick={() => setIsWithdrawModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleWithdraw} className="p-5 space-y-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex justify-between items-center">
                <div>
                  <p className="text-[11px] text-slate-500 font-medium">Available Balance</p>
                  <p className="text-sm font-bold text-slate-900">
                    ₹{Number(selectedAccount.balance).toFixed(2)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-500 font-medium">Minimum Threshold</p>
                  <p className="text-sm font-semibold text-rose-600">
                    ₹{Number(selectedAccount.minBalance).toFixed(2)}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Withdrawal Amount (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  placeholder="e.g. 2000"
                  value={withdrawForm.amount}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, amount: e.target.value })}
                  className="w-full text-base font-bold font-mono p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 text-rose-800"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Withdrawal Date (Business Date)</label>
                <input
                  type="date"
                  value={withdrawForm.businessDate}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, businessDate: e.target.value })}
                  className="w-full text-xs font-mono p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                  required
                />
                <p className="text-[11px] text-slate-400 mt-1">Select a past date to record a backdated withdrawal.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Voucher / Ref Number</label>
                <input
                  type="text"
                  value={withdrawForm.transactionRef}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, transactionRef: e.target.value })}
                  className="w-full text-xs font-mono p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Note (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Member emergency withdrawal"
                  value={withdrawForm.note}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, note: e.target.value })}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setIsWithdrawModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="bg-rose-600 hover:bg-rose-700" isLoading={isLoading}>
                  Authorize Withdrawal
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Periodic Interest */}
      {isInterestModal && selectedAccount && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-amber-50/50">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Post Periodic Savings Interest</h3>
                <p className="text-xs text-slate-500">
                  {selectedAccount.accountNumber} ({selectedAccount.customer.fullName})
                </p>
              </div>
              <button onClick={() => setIsInterestModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePostInterest} className="p-5 space-y-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Current Balance Basis:</span>
                  <span className="font-bold text-slate-900">₹{Number(selectedAccount.balance).toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Annual Product Rate:</span>
                  <span className="font-bold text-emerald-600">{selectedAccount.interestRate}%</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Accrual Period (YYYY-MM)</label>
                <input
                  type="month"
                  value={interestForm.accrualPeriod}
                  onChange={(e) => setInterestForm({ ...interestForm, accrualPeriod: e.target.value })}
                  className="w-full text-xs font-mono p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  required
                />
                <p className="text-[11px] text-slate-400 mt-1">Strictly idempotent: each account can only have 1 interest posting per period.</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Calculation Date</label>
                  <input
                    type="date"
                    value={interestForm.calculationDate}
                    onChange={(e) => setInterestForm({ ...interestForm, calculationDate: e.target.value })}
                    className="w-full text-xs font-mono p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Days in Period</label>
                  <input
                    type="number"
                    min="1"
                    max="366"
                    value={interestForm.daysCount}
                    onChange={(e) => setInterestForm({ ...interestForm, daysCount: parseInt(e.target.value, 10) })}
                    className="w-full text-xs font-mono p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                    required
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setIsInterestModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="bg-amber-600 hover:bg-amber-700 text-white" isLoading={isLoading}>
                  Calculate & Credit Interest
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer/Modal: Statement & History */}
      {isStatementModal && detailedAccount && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Account Statement & Audit Trail</h3>
                <p className="text-xs text-slate-500">
                  {detailedAccount.accountNumber} &bull; {detailedAccount.customer.fullName} ({detailedAccount.customer.customerCode})
                </p>
              </div>
              <button onClick={() => setIsStatementModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 border-b border-slate-200 bg-white grid grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-400 font-medium">Product</span>
                <p className="font-bold text-slate-800">{detailedAccount.productName}</p>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Current Balance</span>
                <p className="font-bold text-base text-blue-600">₹{Number(detailedAccount.balance).toFixed(2)}</p>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Minimum Balance</span>
                <p className="font-bold text-slate-800">₹{Number(detailedAccount.minBalance).toFixed(2)}</p>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Interest Rate</span>
                <p className="font-bold text-emerald-600">{detailedAccount.interestRate}% p.a.</p>
              </div>
            </div>

            {/* Attached Opening Documents */}
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 text-xs">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-bold uppercase tracking-wider text-[11px] text-slate-700 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-blue-600" />
                  Account Opening & Supporting Documents ({detailedAccount.documents?.length || 0})
                </span>
              </div>
              {detailedAccount.documents && detailedAccount.documents.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {detailedAccount.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200"
                    >
                      <div className="flex items-center gap-2 min-w-0 pr-2">
                        <FileText className="h-4 w-4 text-blue-600 shrink-0" />
                        <span className="font-medium text-slate-800 truncate" title={doc.fileName}>
                          {doc.fileName}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono shrink-0">
                          ({(doc.fileSize / 1024).toFixed(1)} KB)
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={`/api/savings/accounts/${detailedAccount.id}/documents/${doc.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-blue-600 hover:text-blue-800 font-semibold px-2 py-0.5 rounded hover:bg-blue-50 border border-blue-200"
                        >
                          View
                        </a>
                        <a
                          href={`/api/savings/accounts/${detailedAccount.id}/documents/${doc.id}?download=true`}
                          className="text-[11px] text-slate-600 hover:text-slate-900 font-semibold px-2 py-0.5 rounded hover:bg-slate-100 border border-slate-200"
                        >
                          Download
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-400 italic text-[11px]">No supporting documents attached when opening this account.</p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Transaction History</h4>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Balance After</TableHead>
                    <TableHead>Desk / Channel</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detailedAccount.transactions?.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="p-0">
                        <TableEmptyState message="No transactions yet. All deposits and withdrawals will appear here." />
                      </TableCell>
                    </TableRow>
                  ) : (
                    detailedAccount.transactions?.map((tx) => (
                      <TableRow key={tx.id}>
                        <TableCell className="text-xs font-mono text-slate-600">{tx.businessDate}</TableCell>
                        <TableCell className="text-xs font-mono font-semibold text-slate-800">{tx.transactionRef}</TableCell>
                        <TableCell>
                          <Badge variant={tx.type === "DEPOSIT" ? "success" : tx.type === "WITHDRAWAL" ? "danger" : "info"}>
                            {tx.type}
                          </Badge>
                        </TableCell>
                        <TableCell className={`text-right font-mono text-xs font-bold ${tx.type === "DEPOSIT" || tx.type === "INTEREST" ? "text-emerald-700" : "text-rose-700"}`}>
                          {tx.type === "WITHDRAWAL" ? "-" : "+"}₹{Number(tx.amount).toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-bold text-slate-900">
                          ₹{Number(tx.balanceAfter).toFixed(2)}
                        </TableCell>
                        <TableCell className="text-xs text-slate-500">{tx.cashAccount?.name || "Ledger Entry"}</TableCell>
                        <TableCell>
                          <Badge variant={tx.isReversed ? "danger" : "neutral"}>
                            {tx.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {!tx.isReversed && (tx.type === "DEPOSIT" || tx.type === "WITHDRAWAL") && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedTransaction(tx);
                                setIsReverseModal(true);
                              }}
                              className="h-6 px-2 text-[11px] text-rose-600 hover:text-rose-800"
                            >
                              <RotateCcw className="w-3 h-3 mr-1" />
                              Reverse
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setIsStatementModal(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Reverse Savings Transaction */}
      {isReverseModal && selectedTransaction && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-rose-50/50">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Reverse Financial Transaction</h3>
                <p className="text-xs text-slate-500">Ref: {selectedTransaction.transactionRef} (₹{Number(selectedTransaction.amount).toFixed(2)})</p>
              </div>
              <button onClick={() => setIsReverseModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReverseTransaction} className="p-5 space-y-4">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Posting a reversal creates compensating double-entry journal lines, restores member balance, and marks this transaction REVERSED in audit trails.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason for Reversal</label>
                <textarea
                  rows={3}
                  placeholder="Provide explicit operational rationale for audit compliance..."
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                  required
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setIsReverseModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="bg-rose-600 hover:bg-rose-700" isLoading={isLoading}>
                  Confirm Reversal
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reject Pending Savings Request */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-rose-50/50">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Reject Savings Request</h3>
                <p className="text-xs text-slate-500">{rejectTarget.label}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRejectTarget(null);
                  setRejectError(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmReject} className="p-5 space-y-4">
              {rejectError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{rejectError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Rejection Reason *
                </label>
                <textarea
                  rows={3}
                  placeholder="Provide a clear reason for rejection..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                  required
                />
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setRejectTarget(null);
                    setRejectError(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="bg-rose-600 hover:bg-rose-700"
                  isLoading={isLoading}
                >
                  Confirm Rejection
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

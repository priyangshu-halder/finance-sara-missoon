"use client";

import React, { useMemo, useState } from "react";
import Decimal from "decimal.js";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CalendarClock,
  BadgePercent,
  Receipt,
  FileText,
  PiggyBank,
  ArrowDownRight,
  ArrowUpRight,
  Wallet,
  ArrowLeftRight,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Lock,
  ExternalLink,
  History,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { DocumentUploader } from "@/components/ui/DocumentUploader";

type TabId =
  | "loans"
  | "collections"
  | "expenses"
  | "savings-open"
  | "savings-deposit"
  | "savings-withdraw"
  | "td-open"
  | "td-ops"
  | "transfers";

interface CustomerOption {
  id: string;
  customerCode: string;
  fullName: string;
  phone: string;
}

interface LoanSchemeOption {
  id: string;
  code: string;
  name: string;
  versions: Array<{
    principalAmount?: string | null;
    totalRepaymentAmount?: string | null;
    termMonths: number;
    repaymentFrequency: string;
  }>;
}

interface ApprovedAppOption {
  id: string;
  requestedPrincipal: string;
  requestedTermMonths: number;
  totalRepaymentAmount?: string | null;
  purpose: string;
  customer: { id: string; customerCode: string; fullName: string };
  scheme: {
    id: string;
    code: string;
    name: string;
    versions: Array<{ repaymentFrequency: string }>;
  };
}

interface ActiveLoanOption {
  id: string;
  loanAccountNumber: string;
  principalDisbursed: string;
  principalOutstanding: string;
  customer: { id: string; customerCode: string; fullName: string };
  scheme: { id: string; code: string; name: string };
}

interface SavingsAccountOption {
  id: string;
  accountNumber: string;
  productName: string;
  balance: string;
  minBalance: string;
  customer: { id: string; customerCode: string; fullName: string };
}

interface DepositProductOption {
  id: string;
  code: string;
  name: string;
  productType: "FD" | "RD" | string;
  interestRate: string;
  interestMethod: string;
  termMonths: number;
  minPrincipal: string;
  maxPrincipal: string;
  installmentFrequency: string;
}

interface TermDepositOption {
  id: string;
  accountNumber: string;
  principal: string;
  currentBalance: string;
  interestRate: string;
  depositDate: string;
  maturityDate: string;
  customer: { id: string; customerCode: string; fullName: string };
  product: { id: string; code: string; name: string; productType: string; termMonths: number };
  rdInstallments: Array<{
    id: string;
    installmentNumber: number;
    dueDate: string;
    amountDue: string;
    status: string;
  }>;
}

interface ExpenseCategoryOption {
  id: string;
  code: string;
  name: string;
  chartOfAccountId: string | null;
}

interface ExpenseCoaOption {
  id: string;
  code: string;
  name: string;
}

interface ApprovedExpenseOption {
  id: string;
  voucherNumber: string;
  category: string;
  amount: string;
  expenseDate: string;
  payee: string;
}

interface CashAccountOption {
  id: string;
  code: string;
  name: string;
  accountType: string;
  balance: string;
}

interface Props {
  defaultDate: string;
  isSuperAdmin: boolean;
  userPermissions: string[];
  customers: CustomerOption[];
  schemes: LoanSchemeOption[];
  approvedApplications: ApprovedAppOption[];
  activeLoans: ActiveLoanOption[];
  savingsAccounts: SavingsAccountOption[];
  allSavingsCustomerEntries?: Array<{ customerId: string; accountNumber: string }>;
  depositProducts: DepositProductOption[];
  termDeposits: TermDepositOption[];
  expenseCategories: ExpenseCategoryOption[];
  expenseCoas: ExpenseCoaOption[];
  approvedExpenses: ApprovedExpenseOption[];
  cashAccounts: CashAccountOption[];
}

interface SessionLogItem {
  id: string;
  type: string;
  businessDate: string;
  summary: string;
  createdAt: string;
}

function addMonthsIso(dateStr: string, months: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  const origDay = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months, 1);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(origDay, lastDay));
  return d.toISOString().slice(0, 10);
}

function makeRef(prefix: string): string {
  return `${prefix}-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
}

export function BackdatedEntriesClient({
  defaultDate,
  isSuperAdmin,
  userPermissions,
  customers,
  schemes,
  approvedApplications,
  activeLoans,
  savingsAccounts,
  allSavingsCustomerEntries = [],
  depositProducts,
  termDeposits,
  expenseCategories,
  expenseCoas,
  approvedExpenses,
  cashAccounts,
}: Props) {
  const router = useRouter();
  const perms = useMemo(() => new Set(userPermissions), [userPermissions]);
  const hasPerm = (...codes: string[]) => isSuperAdmin || codes.some((c) => perms.has(c));

  const [activeTab, setActiveTab] = useState<TabId>("loans");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [sessionLog, setSessionLog] = useState<SessionLogItem[]>([]);

  const recordLog = (type: string, businessDate: string, summary: string) => {
    setSessionLog((prev) => [
      {
        id: `${Date.now()}-${Math.random()}`,
        type,
        businessDate,
        summary,
        createdAt: new Date().toLocaleTimeString("en-IN"),
      },
      ...prev,
    ]);
  };

  // --- Form States ---
  const [loanAppForm, setLoanAppForm] = useState({
    customerId: customers[0]?.id || "",
    schemeId: schemes[0]?.id || "",
    requestedPrincipal: schemes[0]?.versions[0]?.principalAmount || "",
    requestedTermMonths: String(schemes[0]?.versions[0]?.termMonths || 12),
    totalRepaymentAmount: schemes[0]?.versions[0]?.totalRepaymentAmount || "",
    historicalDate: defaultDate,
    collectedAmount: "",
  });

  const [collectionForm, setCollectionForm] = useState({
    loanAccountId: activeLoans[0]?.id || "",
    cashAccountId: cashAccounts[0]?.id || "",
    businessDate: defaultDate,
    amount: "",
    paymentMethod: "CASH" as "CASH" | "BANK_TRANSFER" | "UPI" | "CHEQUE",
    receiptNumber: makeRef("BD-RCPT"),
    reference: "",
  });

  const [expenseForm, setExpenseForm] = useState({
    voucherNumber: makeRef("BD-EXP"),
    categoryId: expenseCategories[0]?.id || "",
    category: expenseCategories[0]?.name || "General Operating Expense",
    chartOfAccountId: expenseCategories[0]?.chartOfAccountId || expenseCoas[0]?.id || "",
    amount: "",
    expenseDate: defaultDate,
    payee: "",
    paymentMethod: "CASH" as "CASH" | "BANK_TRANSFER" | "CHEQUE" | "UPI",
    description: "",
    supportingRef: "",
    autoSubmit: true,
  });

  // Enforce one savings account per customer (matching main Savings page)
  const existingSavingsByCustomerId = useMemo(
    () =>
      new Map(
        allSavingsCustomerEntries.map((entry) => [entry.customerId, entry.accountNumber])
      ),
    [allSavingsCustomerEntries]
  );
  const firstEligibleSavingsCustomerId = useMemo(
    () => customers.find((c) => !existingSavingsByCustomerId.has(c.id))?.id || "",
    [customers, existingSavingsByCustomerId]
  );

  const [savingsOpenFiles, setSavingsOpenFiles] = useState<File[]>([]);
  const [savingsOpenForm, setSavingsOpenForm] = useState({
    customerId: firstEligibleSavingsCustomerId,
    accountNumber: makeRef("SV"),
    productName: "Member General Savings",
    interestRate: "4.0000",
    openingDate: defaultDate,
    initialDeposit: "",
  });

  const [savingsDepositForm, setSavingsDepositForm] = useState({
    accountId: savingsAccounts[0]?.id || "",
    businessDate: defaultDate,
    amount: "",
    cashAccountId: cashAccounts[0]?.id || "",
    transactionRef: makeRef("BD-DEP"),
    note: "",
  });

  const [savingsWithdrawForm, setSavingsWithdrawForm] = useState({
    accountId: savingsAccounts[0]?.id || "",
    businessDate: defaultDate,
    amount: "",
    cashAccountId: cashAccounts[0]?.id || "",
    transactionRef: makeRef("BD-WD"),
    note: "",
  });

  const fdProducts = useMemo(
    () => depositProducts.filter((p) => p.productType === "FD"),
    [depositProducts]
  );
  const rdProducts = useMemo(
    () => depositProducts.filter((p) => p.productType === "RD"),
    [depositProducts]
  );

  const [tdOpenForm, setTdOpenForm] = useState(() => {
    const initialType: "FD" | "RD" = fdProducts.length > 0 || rdProducts.length === 0 ? "FD" : "RD";
    const initialProd = initialType === "FD" ? fdProducts[0] : rdProducts[0];
    const initialMonths = String(initialProd?.termMonths || 12);
    return {
      depositType: initialType,
      customerId: customers[0]?.id || "",
      productId: initialProd?.id || "",
      accountNumber: makeRef(initialType),
      principal: "",
      maturityAmount: "",
      termMonths: initialMonths,
      interestRate: initialType === "RD" ? initialProd?.interestRate || "7.0000" : "0.0000",
      depositDate: defaultDate,
      maturityDate: addMonthsIso(defaultDate, Math.max(1, parseInt(initialMonths, 10) || 12)),
      payoutInstruction: "PAYOUT_TO_SAVINGS" as "PAYOUT_TO_SAVINGS" | "PAYOUT_TO_BANK" | "REINVEST",
      nomineeName: "",
      nomineeRelation: "",
    };
  });

  const activeRdAccounts = useMemo(
    () => termDeposits.filter((t) => t.product.productType === "RD"),
    [termDeposits]
  );

  const [rdPayForm, setRdPayForm] = useState({
    accountId: activeRdAccounts[0]?.id || "",
    installmentNumber: String(activeRdAccounts[0]?.rdInstallments[0]?.installmentNumber || 1),
    amount: activeRdAccounts[0]?.rdInstallments[0]?.amountDue || activeRdAccounts[0]?.principal || "",
    businessDate: defaultDate,
    cashAccountId: cashAccounts[0]?.id || "",
    transactionRef: makeRef("BD-RD"),
  });

  const [tdCloseForm, setTdCloseForm] = useState({
    accountId: termDeposits[0]?.id || "",
    action: "PAYOUT" as "PAYOUT" | "PREMATURE_CLOSE",
    businessDate: defaultDate,
    amount: "",
    cashAccountId: cashAccounts[0]?.id || "",
    reason: "Historical account closure entry",
  });

  const [transferForm, setTransferForm] = useState({
    fromCashAccountId: cashAccounts[0]?.id || "",
    toCashAccountId: cashAccounts[1]?.id || cashAccounts[0]?.id || "",
    amount: "",
    businessDate: defaultDate,
    description: "Backdated internal cash/bank transfer",
  });

  const selectedTdProduct = depositProducts.find((p) => p.id === tdOpenForm.productId);
  const computedTdMaturityDate = addMonthsIso(
    tdOpenForm.depositDate,
    Math.max(1, parseInt(tdOpenForm.termMonths || "12", 10) || 12)
  );
  const rdProjectedSummary = useMemo(() => {
    if (tdOpenForm.depositType !== "RD") return null;
    const rawMonthly = tdOpenForm.principal.trim();
    const months = parseInt(tdOpenForm.termMonths || "0", 10);
    if (!rawMonthly || !Number.isFinite(Number(rawMonthly)) || Number(rawMonthly) <= 0 || months < 1) {
      return null;
    }
    const monthly = new Decimal(rawMonthly);
    const rate = new Decimal(tdOpenForm.interestRate || selectedTdProduct?.interestRate || "7.0");
    const totalDeposit = monthly.times(months);
    const estInterest = monthly.times(months * (months + 1)).times(rate).div(2400);
    const projectedMaturity = totalDeposit.plus(estInterest);
    return {
      totalDeposit: totalDeposit.toFixed(2),
      estInterest: estInterest.toFixed(2),
      projectedMaturity: projectedMaturity.toFixed(2),
      rate: rate.toFixed(2),
    };
  }, [tdOpenForm.depositType, tdOpenForm.principal, tdOpenForm.termMonths, tdOpenForm.interestRate, selectedTdProduct]);

  const parseError = (data: Record<string, unknown>, fallback: string): string => {
    const err = data.error as { message?: string } | undefined;
    return err?.message || (typeof data.message === "string" ? data.message : fallback);
  };

  // --- Submit Handlers ---
  const handleCreateLoanApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const collectedVal = loanAppForm.collectedAmount.trim();
      const res = await fetch("/api/backdated/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: loanAppForm.customerId,
          schemeId: loanAppForm.schemeId,
          requestedPrincipal: loanAppForm.requestedPrincipal || undefined,
          requestedTermMonths: loanAppForm.requestedTermMonths
            ? parseInt(loanAppForm.requestedTermMonths, 10)
            : undefined,
          totalRepaymentAmount: loanAppForm.totalRepaymentAmount || undefined,
          disbursementDate: loanAppForm.historicalDate,
          ...(collectedVal && Number(collectedVal) > 0
            ? { collectedAmount: collectedVal }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data, "Failed to digitize ongoing loan"));
      const loanNum = data.result?.loanAccount?.loanAccountNumber || "";
      const isCompleted = data.finalStatus === "CLOSED";
      const msg = isCompleted
        ? `Loan ${loanNum} digitized as COMPLETED (CLOSED) on ${loanAppForm.historicalDate} — full ₹${data.collectedAmount} recorded.`
        : Number(data.collectedAmount || "0") > 0
        ? `Ongoing loan ${loanNum} digitized on ${loanAppForm.historicalDate} — ₹${data.collectedAmount} collected so far, ₹${data.remainingBalance} remaining for standard collection.`
        : `Ongoing loan ${loanNum} digitized & activated on ${loanAppForm.historicalDate} (schedule and GL voucher posted).`;
      setFeedback({ type: "success", message: msg });
      recordLog(isCompleted ? "COMPLETED LOAN" : "ONGOING LOAN", loanAppForm.historicalDate, msg);
      setLoanAppForm((f) => ({ ...f, collectedAmount: "" }));
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/collections/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loanAccountId: collectionForm.loanAccountId,
          cashAccountId: collectionForm.cashAccountId,
          receiptNumber: collectionForm.receiptNumber.trim(),
          businessDate: collectionForm.businessDate,
          amount: Number(collectionForm.amount).toFixed(4),
          paymentMethod: collectionForm.paymentMethod,
          reference: collectionForm.reference.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data, "Failed to record backdated collection receipt"));
      const msg = `Collection receipt ${collectionForm.receiptNumber} of ₹${collectionForm.amount} posted on ${collectionForm.businessDate}.`;
      setFeedback({ type: "success", message: msg });
      recordLog("COLLECTION RECEIPT", collectionForm.businessDate, msg);
      setCollectionForm((f) => ({ ...f, amount: "", reference: "", receiptNumber: makeRef("BD-RCPT") }));
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/backdated/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voucherNumber: expenseForm.voucherNumber.trim() || undefined,
          categoryId: expenseForm.categoryId || undefined,
          category: expenseForm.category,
          chartOfAccountId: expenseForm.chartOfAccountId || undefined,
          amount: Number(expenseForm.amount).toFixed(4),
          expenseDate: expenseForm.expenseDate,
          payee: expenseForm.payee.trim(),
          paymentMethod: expenseForm.paymentMethod,
          description: expenseForm.description.trim() || undefined,
          supportingRef: expenseForm.supportingRef.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data, "Failed to record and post backdated expense"));
      const msg = `Expense ${data.voucherNumber || expenseForm.voucherNumber} (₹${expenseForm.amount}) recorded & posted to accounting on ${expenseForm.expenseDate}.`;
      setFeedback({ type: "success", message: msg });
      recordLog("EXPENSE POSTED", expenseForm.expenseDate, msg);
      setExpenseForm((f) => ({
        ...f,
        voucherNumber: makeRef("BD-EXP"),
        amount: "",
        payee: "",
        description: "",
        supportingRef: "",
      }));
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSavings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      if (!savingsOpenForm.customerId) {
        throw new Error("Please select an eligible customer without an existing savings account.");
      }
      const existingAccNum = existingSavingsByCustomerId.get(savingsOpenForm.customerId);
      if (existingAccNum) {
        throw new Error(
          `This customer already has a savings account (${existingAccNum}). Only one savings account is allowed per customer.`
        );
      }

      const initAmt = parseFloat(savingsOpenForm.initialDeposit || "0");
      const formData = new FormData();
      formData.append("customerId", savingsOpenForm.customerId);
      formData.append("accountNumber", savingsOpenForm.accountNumber.trim());
      formData.append("productName", savingsOpenForm.productName.trim());
      formData.append("minBalance", "0.0000");
      formData.append("interestRate", Number(savingsOpenForm.interestRate || 0).toFixed(4));
      formData.append("requireApproval", "false");
      if (initAmt > 0) {
        formData.append("initialDepositAmount", initAmt.toFixed(4));
        formData.append("initialDepositDate", savingsOpenForm.openingDate);
      }
      for (const f of savingsOpenFiles) {
        formData.append("documents", f);
      }

      const createRes = await fetch("/api/savings/accounts", {
        method: "POST",
        body: formData,
      });
      const account = await createRes.json();
      if (!createRes.ok) throw new Error(parseError(account, "Failed to open savings account"));

      const msg =
        initAmt > 0
          ? `Savings account ${account.accountNumber} opened with ₹${initAmt.toFixed(2)} initial deposit posted on ${savingsOpenForm.openingDate}.`
          : `Savings account ${account.accountNumber} opened (zero balance).`;
      setFeedback({ type: "success", message: msg });
      recordLog("SAVINGS ACCOUNT", savingsOpenForm.openingDate, msg);
      setSavingsOpenFiles([]);
      setSavingsOpenForm((f) => ({
        ...f,
        customerId:
          customers.find(
            (c) => c.id !== f.customerId && !existingSavingsByCustomerId.has(c.id)
          )?.id || "",
        accountNumber: makeRef("SV"),
        initialDeposit: "",
      }));
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavingsDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/savings/accounts/${savingsDepositForm.accountId}/deposit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(savingsDepositForm.amount).toFixed(4),
          businessDate: savingsDepositForm.businessDate,
          transactionRef: savingsDepositForm.transactionRef.trim(),
          cashAccountId: savingsDepositForm.cashAccountId || undefined,
          note: savingsDepositForm.note.trim() || undefined,
          requireApproval: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data, "Failed to post backdated savings deposit"));
      const msg = `Savings deposit of ₹${savingsDepositForm.amount} posted on ${savingsDepositForm.businessDate} (${savingsDepositForm.transactionRef}).`;
      setFeedback({ type: "success", message: msg });
      recordLog("SAVINGS DEPOSIT", savingsDepositForm.businessDate, msg);
      setSavingsDepositForm((f) => ({ ...f, amount: "", note: "", transactionRef: makeRef("BD-DEP") }));
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavingsWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/savings/accounts/${savingsWithdrawForm.accountId}/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(savingsWithdrawForm.amount).toFixed(4),
          businessDate: savingsWithdrawForm.businessDate,
          transactionRef: savingsWithdrawForm.transactionRef.trim(),
          cashAccountId: savingsWithdrawForm.cashAccountId || undefined,
          note: savingsWithdrawForm.note.trim() || undefined,
          requireApproval: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data, "Failed to post backdated savings withdrawal"));
      const msg = `Savings withdrawal of ₹${savingsWithdrawForm.amount} posted on ${savingsWithdrawForm.businessDate} (${savingsWithdrawForm.transactionRef}).`;
      setFeedback({ type: "success", message: msg });
      recordLog("SAVINGS WITHDRAWAL", savingsWithdrawForm.businessDate, msg);
      setSavingsWithdrawForm((f) => ({ ...f, amount: "", note: "", transactionRef: makeRef("BD-WD") }));
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenTermDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const isFd = tdOpenForm.depositType === "FD";
      const principalRaw = tdOpenForm.principal.trim();
      const months = parseInt(tdOpenForm.termMonths, 10);

      if (!principalRaw || !Number.isFinite(Number(principalRaw)) || Number(principalRaw) <= 0) {
        throw new Error(isFd ? "Please enter a valid capital amount." : "Please enter a valid monthly installment amount.");
      }
      if (!months || months < 1) {
        throw new Error("Please enter a valid time period in months.");
      }

      const principalDec = new Decimal(principalRaw);
      let prodId = tdOpenForm.productId;
      let interestRatePayload: string;
      let projectedMaturityPayload: string;
      let finalMaturityDate = isFd ? tdOpenForm.maturityDate || computedTdMaturityDate : computedTdMaturityDate;

      if (isFd) {
        const maturityRaw = tdOpenForm.maturityAmount.trim();
        if (!maturityRaw || !Number.isFinite(Number(maturityRaw)) || Number(maturityRaw) <= 0) {
          throw new Error("Please enter a valid FD maturity amount.");
        }
        const maturityDec = new Decimal(maturityRaw);

        // Align with DepositsClient: silently ensure a backing FD product exists if none configured
        let fdProd = fdProducts.find((p) => p.id === prodId) || fdProducts[0];
        if (!fdProd) {
          const autoRes = await fetch("/api/term-deposits/products", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              code: `FD-STD-${Date.now().toString().slice(-4)}`,
              name: "Fixed Deposit",
              productType: "FD",
              interestRate: "0.0000",
              interestMethod: "SIMPLE",
              termMonths: months,
              minPrincipal: "1.0000",
              maxPrincipal: "999999999.0000",
              prematurePenaltyRate: "0.0000",
              installmentFrequency: "MONTHLY",
              status: "ACTIVE",
            }),
          });
          if (autoRes.ok) {
            fdProd = await autoRes.json();
          }
        }
        if (!fdProd) {
          throw new Error("Unable to initialize Fixed Deposit configuration.");
        }
        prodId = fdProd.id;
        interestRatePayload = "0.0000";
        projectedMaturityPayload = maturityDec.toFixed(4);
      } else {
        const rdProd = rdProducts.find((p) => p.id === prodId) || rdProducts[0];
        if (!rdProd) {
          throw new Error("No Recurring Deposit scheme found. Please configure a deposit product first.");
        }
        prodId = rdProd.id;
        const rateDec = new Decimal(tdOpenForm.interestRate || rdProd.interestRate || "7.0");
        const totalDeposit = principalDec.times(months);
        const estInterest = principalDec.times(months * (months + 1)).times(rateDec).div(2400);
        interestRatePayload = rateDec.toFixed(4);
        projectedMaturityPayload = totalDeposit.plus(estInterest).toFixed(2);
        finalMaturityDate = computedTdMaturityDate;
      }

      const res = await fetch("/api/term-deposits/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: tdOpenForm.customerId,
          productId: prodId,
          accountNumber: tdOpenForm.accountNumber.trim(),
          principal: principalDec.toFixed(4),
          termMonths: months,
          interestRate: interestRatePayload,
          projectedMaturityValue: projectedMaturityPayload,
          depositDate: tdOpenForm.depositDate,
          maturityDate: finalMaturityDate,
          payoutInstruction: "PAYOUT_TO_SAVINGS",
          nomineeName: tdOpenForm.nomineeName.trim() || undefined,
          nomineeRelation: tdOpenForm.nomineeRelation.trim() || undefined,
          status: "ACTIVE",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data, "Failed to open backdated RD/FD account"));
      const label = isFd ? "FD" : "RD";
      const msg = `${label} account ${data.accountNumber || tdOpenForm.accountNumber} opened with start date ${tdOpenForm.depositDate} (maturity ${finalMaturityDate}).`;
      setFeedback({ type: "success", message: msg });
      recordLog(`${label} OPENING`, tdOpenForm.depositDate, msg);
      setTdOpenForm((f) => ({
        ...f,
        accountNumber: makeRef(label),
        principal: "",
        maturityAmount: "",
        nomineeName: "",
        nomineeRelation: "",
      }));
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayRdInstallment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/term-deposits/accounts/${rdPayForm.accountId}/rd-installments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          installmentNumber: parseInt(rdPayForm.installmentNumber, 10),
          amount: Number(rdPayForm.amount).toFixed(4),
          businessDate: rdPayForm.businessDate,
          cashAccountId: rdPayForm.cashAccountId || undefined,
          transactionRef: rdPayForm.transactionRef.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data, "Failed to post backdated RD installment"));
      const msg = `RD installment #${rdPayForm.installmentNumber} of ₹${rdPayForm.amount} posted on ${rdPayForm.businessDate}.`;
      setFeedback({ type: "success", message: msg });
      recordLog("RD INSTALLMENT", rdPayForm.businessDate, msg);
      setRdPayForm((f) => ({ ...f, transactionRef: makeRef("BD-RD") }));
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseTermDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const isPayout = tdCloseForm.action === "PAYOUT";
      const url = isPayout
        ? `/api/term-deposits/accounts/${tdCloseForm.accountId}/payout`
        : `/api/term-deposits/accounts/${tdCloseForm.accountId}/premature-close`;
      const payload = isPayout
        ? {
            payoutDate: tdCloseForm.businessDate,
            ...(tdCloseForm.amount ? { payoutAmount: Number(tdCloseForm.amount).toFixed(4) } : {}),
            cashAccountId: tdCloseForm.cashAccountId || undefined,
          }
        : {
            closureDate: tdCloseForm.businessDate,
            ...(tdCloseForm.amount ? { closureAmount: Number(tdCloseForm.amount).toFixed(4) } : {}),
            cashAccountId: tdCloseForm.cashAccountId || undefined,
            reason: tdCloseForm.reason.trim(),
          };
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data, "Failed to process backdated RD/FD closure"));
      const msg = `${isPayout ? "Maturity payout" : "Premature closure"} processed on ${tdCloseForm.businessDate}.`;
      setFeedback({ type: "success", message: msg });
      recordLog(isPayout ? "TD PAYOUT" : "TD CLOSURE", tdCloseForm.businessDate, msg);
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleInternalTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/accounting/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromCashAccountId: transferForm.fromCashAccountId,
          toCashAccountId: transferForm.toCashAccountId,
          amount: Number(transferForm.amount).toFixed(4),
          businessDate: transferForm.businessDate,
          description: transferForm.description.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data, "Failed to post backdated transfer"));
      const msg = `Internal transfer of ₹${transferForm.amount} posted on ${transferForm.businessDate}.`;
      setFeedback({ type: "success", message: msg });
      recordLog("CASH/BANK TRANSFER", transferForm.businessDate, msg);
      setTransferForm((f) => ({ ...f, amount: "" }));
      router.refresh();
    } catch (err: unknown) {
      setFeedback({ type: "error", message: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const tabs: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }>; allowed: boolean }> = [
    { id: "loans", label: "Loans", icon: BadgePercent, allowed: hasPerm("loan.disbursement.post", "loan.disbursement.approve", "loan.disbursement.create", "loan.application.create") },
    { id: "collections", label: "Repayments", icon: Receipt, allowed: hasPerm("collection.receipt.create") },
    { id: "expenses", label: "Expenses", icon: FileText, allowed: hasPerm("expense.submit", "expense.create", "expense.post", "expense.payment.record") },
    { id: "savings-open", label: "Open Savings", icon: PiggyBank, allowed: hasPerm("savings.account.manage", "savings.account.create") },
    { id: "savings-deposit", label: "Deposit", icon: ArrowDownRight, allowed: hasPerm("savings.deposit.create") },
    { id: "savings-withdraw", label: "Withdraw", icon: ArrowUpRight, allowed: hasPerm("savings.withdrawal.approve") },
    { id: "td-open", label: "Open RD / FD", icon: Wallet, allowed: hasPerm("deposit.product.manage") },
    { id: "td-ops", label: "RD Pay & Closure", icon: CalendarClock, allowed: hasPerm("deposit.product.manage", "deposit.interest.post") },
  ];

  const activeTabMeta = tabs.find((t) => t.id === activeTab);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <CalendarClock className="h-6 w-6 text-blue-600" />
            Backdated Historical Data Entry
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Record previous and historical loans, repayments, expenses, savings accounts, deposits, withdrawals, RD/FD records, and transfers using their actual business dates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/accounting?tab=daybook">
            <Button variant="outline" size="sm" className="text-xs">
              <ExternalLink className="h-3.5 w-3.5 mr-1" />
              View Daybook
            </Button>
          </Link>
          <Link href="/accounting?tab=cashbook">
            <Button variant="outline" size="sm" className="text-xs">
              <ExternalLink className="h-3.5 w-3.5 mr-1" />
              View Cashbook
            </Button>
          </Link>
        </div>
      </div>

      {/* Accounting Integrity Warning Banner */}
      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-semibold">Audited Double-Entry Posting Rules Apply</p>
          <p className="text-amber-800/90">
            Every entry posts a balanced double-entry journal stamped with the selected <strong>Business Date</strong> (separate from today&apos;s audit timestamp).
            Closed fiscal periods are strictly locked. Entries posted to finalized Daily Sheet dates trigger a variance notice under Accounting &rarr; Daily Sheet.
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <span className="font-medium">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-xl border border-slate-200 shadow-sm">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                isActive
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {!tab.allowed && <Lock className="h-3 w-3 opacity-60" />}
            </button>
          );
        })}
      </div>

      {/* Permission Guard Message */}
      {activeTabMeta && !activeTabMeta.allowed ? (
        <Card>
          <CardContent className="py-12 text-center space-y-2">
            <Lock className="h-8 w-8 text-slate-400 mx-auto" />
            <p className="text-sm font-bold text-slate-700">Permission Required</p>
            <p className="text-xs text-slate-500">
              Your account does not currently have permission to post entries in <strong>{activeTabMeta.label}</strong>. Contact an administrator to assign the required role permissions.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* TAB 1: LOANS */}
          {activeTab === "loans" && (
            <div className="max-w-2xl">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Digitize Ongoing / Previous Loan</CardTitle>
                  <CardDescription>
                    Super Admin direct entry — no checker/maker approval or document upload required. Enter the amount collected so far for ongoing loans (remaining balance collects normally), or the full repaid total if tenure is already completed.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreateLoanApp} className="space-y-4">
                    <Select
                      label="Borrower *"
                      required
                      value={loanAppForm.customerId}
                      onChange={(e) => setLoanAppForm({ ...loanAppForm, customerId: e.target.value })}
                    >
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.fullName} ({c.customerCode})
                        </option>
                      ))}
                    </Select>

                    <Select
                      label="Loan Scheme *"
                      required
                      value={loanAppForm.schemeId}
                      onChange={(e) => {
                        const s = schemes.find((x) => x.id === e.target.value);
                        const v = s?.versions[0];
                        setLoanAppForm({
                          ...loanAppForm,
                          schemeId: e.target.value,
                          requestedPrincipal: v?.principalAmount || "",
                          requestedTermMonths: String(v?.termMonths || 12),
                          totalRepaymentAmount: v?.totalRepaymentAmount || "",
                        });
                      }}
                    >
                      {schemes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </Select>

                    <div className="grid grid-cols-3 gap-3">
                      <Input
                        label="Principal (₹) *"
                        type="number"
                        step="any"
                        min="1"
                        required
                        value={loanAppForm.requestedPrincipal}
                        onChange={(e) => setLoanAppForm({ ...loanAppForm, requestedPrincipal: e.target.value })}
                      />
                      <Input
                        label="Period (Mo) *"
                        type="number"
                        min="1"
                        max="600"
                        required
                        value={loanAppForm.requestedTermMonths}
                        onChange={(e) => setLoanAppForm({ ...loanAppForm, requestedTermMonths: e.target.value })}
                      />
                      <Input
                        label="Total Repay (₹)"
                        type="number"
                        step="any"
                        min="1"
                        value={loanAppForm.totalRepaymentAmount}
                        onChange={(e) => setLoanAppForm({ ...loanAppForm, totalRepaymentAmount: e.target.value })}
                      />
                    </div>

                    <Input
                      label="Original / Historical Loan Date *"
                      type="date"
                      required
                      value={loanAppForm.historicalDate}
                      onChange={(e) => setLoanAppForm({ ...loanAppForm, historicalDate: e.target.value })}
                    />

                    <Input
                      label="Accumulated Amount Collected So Far (₹)"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00 (Optional — enter full total repaid if tenure completed)"
                      value={loanAppForm.collectedAmount}
                      onChange={(e) => setLoanAppForm({ ...loanAppForm, collectedAmount: e.target.value })}
                      helperText={(() => {
                        const totalTarget = Number(
                          loanAppForm.totalRepaymentAmount || loanAppForm.requestedPrincipal || 0
                        );
                        const collected = Number(loanAppForm.collectedAmount || 0);
                        if (!loanAppForm.collectedAmount.trim() || collected <= 0) {
                          return "Leave blank or 0 if no installments collected yet. Remaining amount collects via standard Collections.";
                        }
                        if (totalTarget > 0 && collected > totalTarget) {
                          return `Exceeds total repayment (₹${totalTarget.toLocaleString("en-IN", { minimumFractionDigits: 2 })}).`;
                        }
                        if (totalTarget > 0 && Math.abs(collected - totalTarget) < 0.005) {
                          return "Full amount repaid — loan tenure will be recorded as COMPLETED (CLOSED).";
                        }
                        const rem = Math.max(0, totalTarget - collected);
                        return `Remaining ₹${rem.toLocaleString("en-IN", { minimumFractionDigits: 2 })} will be collected normally through the application.`;
                      })()}
                    />

                    <Button type="submit" disabled={submitting} className="w-full">
                      {submitting
                        ? "Digitizing..."
                        : Number(loanAppForm.collectedAmount || 0) > 0 &&
                          Number(
                            loanAppForm.totalRepaymentAmount || loanAppForm.requestedPrincipal || 0
                          ) > 0 &&
                          Math.abs(
                            Number(loanAppForm.collectedAmount || 0) -
                              Number(
                                loanAppForm.totalRepaymentAmount ||
                                  loanAppForm.requestedPrincipal ||
                                  0
                              )
                          ) < 0.005
                        ? "Record Completed Loan"
                        : "Create & Activate Ongoing Loan"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 2: COLLECTIONS / REPAYMENTS */}
          {activeTab === "collections" && (
            <Card className="max-w-2xl">
              <CardHeader>
                <CardTitle className="text-base">Record Backdated Loan Repayment / Collection</CardTitle>
                <CardDescription>
                  Post previous installment payments against an active loan on their actual historical payment date.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handlePostCollection} className="space-y-4">
                  <Select
                    label="Active Loan Account *"
                    required
                    value={collectionForm.loanAccountId}
                    onChange={(e) => setCollectionForm({ ...collectionForm, loanAccountId: e.target.value })}
                  >
                    {activeLoans.length === 0 && <option value="">No active loan accounts</option>}
                    {activeLoans.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.loanAccountNumber} — {l.customer.fullName} (Bal: ₹{Number(l.principalOutstanding).toLocaleString("en-IN")})
                      </option>
                    ))}
                  </Select>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Historical Payment Date *"
                      type="date"
                      required
                      value={collectionForm.businessDate}
                      onChange={(e) => setCollectionForm({ ...collectionForm, businessDate: e.target.value })}
                    />
                    <Input
                      label="Amount Received (₹) *"
                      type="number"
                      step="0.01"
                      min="1"
                      required
                      value={collectionForm.amount}
                      onChange={(e) => setCollectionForm({ ...collectionForm, amount: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4">
                    <Select
                      label="Payment Method *"
                      required
                      value={collectionForm.paymentMethod}
                      onChange={(e) =>
                        setCollectionForm({
                          ...collectionForm,
                          paymentMethod: e.target.value as "CASH" | "BANK_TRANSFER" | "UPI" | "CHEQUE",
                        })
                      }
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="CHEQUE">Cheque</option>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Receipt Number *"
                      required
                      value={collectionForm.receiptNumber}
                      onChange={(e) => setCollectionForm({ ...collectionForm, receiptNumber: e.target.value })}
                    />
                    <Input
                      label="External / Ledger Reference"
                      value={collectionForm.reference}
                      onChange={(e) => setCollectionForm({ ...collectionForm, reference: e.target.value })}
                      placeholder="Optional paper receipt ref"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting || !collectionForm.loanAccountId}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {submitting ? "Posting..." : "Post Backdated Collection Receipt"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* TAB 3: EXPENSES */}
          {activeTab === "expenses" && (
            <div className="max-w-2xl">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Record Backdated Expense</CardTitle>
                  <CardDescription>
                    Super Admin direct entry — immediately posts a balanced expense voucher to the accounting books (Daybook, Cashbook, Daily Sheet, and Ledger) using the selected Expense Date.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreateExpense} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="Expense Date *"
                        type="date"
                        required
                        value={expenseForm.expenseDate}
                        onChange={(e) => setExpenseForm({ ...expenseForm, expenseDate: e.target.value })}
                      />
                      <Input
                        label="Amount (₹) *"
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={expenseForm.amount}
                        onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        label="Category *"
                        value={expenseForm.categoryId}
                        onChange={(e) => {
                          const cat = expenseCategories.find((c) => c.id === e.target.value);
                          setExpenseForm({
                            ...expenseForm,
                            categoryId: e.target.value,
                            category: cat?.name || expenseForm.category,
                            chartOfAccountId: cat?.chartOfAccountId || expenseForm.chartOfAccountId,
                          });
                        }}
                      >
                        {expenseCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                        {expenseCategories.length === 0 && <option value="">General Expense</option>}
                      </Select>
                      <Select
                        label="Expense GL Account"
                        value={expenseForm.chartOfAccountId}
                        onChange={(e) => setExpenseForm({ ...expenseForm, chartOfAccountId: e.target.value })}
                      >
                        {expenseCoas.map((coa) => (
                          <option key={coa.id} value={coa.id}>
                            {coa.code} — {coa.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <Input
                      label="Payee / Vendor *"
                      required
                      value={expenseForm.payee}
                      onChange={(e) => setExpenseForm({ ...expenseForm, payee: e.target.value })}
                    />

                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        label="Payment Method"
                        value={expenseForm.paymentMethod}
                        onChange={(e) =>
                          setExpenseForm({
                            ...expenseForm,
                            paymentMethod: e.target.value as "CASH" | "BANK_TRANSFER" | "CHEQUE" | "UPI",
                          })
                        }
                      >
                        <option value="CASH">Cash</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                        <option value="UPI">UPI</option>
                        <option value="CHEQUE">Cheque</option>
                      </Select>
                      <Input
                        label="Voucher Number"
                        value={expenseForm.voucherNumber}
                        onChange={(e) => setExpenseForm({ ...expenseForm, voucherNumber: e.target.value })}
                      />
                    </div>

                    <Input
                      label="Description / Supporting Ref"
                      value={expenseForm.description}
                      onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                      placeholder="Old bill / register details"
                    />

                    <Button type="submit" disabled={submitting} className="w-full">
                      {submitting ? "Posting to Accounting..." : "Record Backdated Expense"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 4: OPEN SAVINGS ACCOUNT */}
          {activeTab === "savings-open" && (
            <Card className="max-w-2xl">
              <CardHeader>
                <CardTitle className="text-base">Open Savings Account with Optional Initial Deposit</CardTitle>
                <CardDescription>
                  Super Admin direct entry — limit one savings account per customer. Supporting documents and initial deposit are both optional.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleOpenSavings} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Select
                        label="Customer *"
                        required
                        value={savingsOpenForm.customerId}
                        onChange={(e) => setSavingsOpenForm({ ...savingsOpenForm, customerId: e.target.value })}
                      >
                        {!firstEligibleSavingsCustomerId && (
                          <option value="">No eligible customers available</option>
                        )}
                        {customers.map((c) => {
                          const existingAcc = existingSavingsByCustomerId.get(c.id);
                          return (
                            <option key={c.id} value={c.id} disabled={Boolean(existingAcc)}>
                              {c.fullName} ({c.customerCode})
                              {existingAcc ? ` — Already has ${existingAcc}` : ""}
                            </option>
                          );
                        })}
                      </Select>
                      {!firstEligibleSavingsCustomerId && (
                        <p className="text-[11px] text-amber-600 mt-1">
                          All listed customers already have a savings account (limit: one per customer).
                        </p>
                      )}
                    </div>
                    <Input
                      label="Account Number *"
                      required
                      value={savingsOpenForm.accountNumber}
                      onChange={(e) => setSavingsOpenForm({ ...savingsOpenForm, accountNumber: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Product Name *"
                      required
                      value={savingsOpenForm.productName}
                      onChange={(e) => setSavingsOpenForm({ ...savingsOpenForm, productName: e.target.value })}
                    />
                    <Input
                      label="Annual Interest Rate (%)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={savingsOpenForm.interestRate}
                      onChange={(e) => setSavingsOpenForm({ ...savingsOpenForm, interestRate: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    <Input
                      label="Opening Date *"
                      type="date"
                      required
                      value={savingsOpenForm.openingDate}
                      onChange={(e) => setSavingsOpenForm({ ...savingsOpenForm, openingDate: e.target.value })}
                    />
                    <Input
                      label="Initial Deposit (₹) (Optional)"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={savingsOpenForm.initialDeposit}
                      onChange={(e) => setSavingsOpenForm({ ...savingsOpenForm, initialDeposit: e.target.value })}
                    />
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <DocumentUploader
                      files={savingsOpenFiles}
                      onChange={setSavingsOpenFiles}
                      label="Attach Account Opening & Supporting Documents (Optional)"
                      helperText="Accepted formats: Images (JPG, PNG, WEBP), PDF, DOC, DOCX. Max 400kb per document."
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting || !firstEligibleSavingsCustomerId}
                    className="w-full"
                  >
                    {submitting ? "Creating..." : "Open Savings Account"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* TAB 5: SAVINGS DEPOSIT */}
          {activeTab === "savings-deposit" && (
            <Card className="max-w-2xl">
              <CardHeader>
                <CardTitle className="text-base">Post Backdated Savings Deposit</CardTitle>
                <CardDescription>
                  Record a historical cash or bank deposit into an active member savings account.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSavingsDeposit} className="space-y-4">
                  <Select
                    label="Savings Account *"
                    required
                    value={savingsDepositForm.accountId}
                    onChange={(e) => setSavingsDepositForm({ ...savingsDepositForm, accountId: e.target.value })}
                  >
                    {savingsAccounts.length === 0 && <option value="">No active savings accounts</option>}
                    {savingsAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.accountNumber} — {acc.customer.fullName} (Bal: ₹{Number(acc.balance).toFixed(2)})
                      </option>
                    ))}
                  </Select>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Deposit Date (Business Date) *"
                      type="date"
                      required
                      value={savingsDepositForm.businessDate}
                      onChange={(e) => setSavingsDepositForm({ ...savingsDepositForm, businessDate: e.target.value })}
                    />
                    <Input
                      label="Amount (₹) *"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={savingsDepositForm.amount}
                      onChange={(e) => setSavingsDepositForm({ ...savingsDepositForm, amount: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4">
                    <Input
                      label="Receipt / Ref Number *"
                      required
                      value={savingsDepositForm.transactionRef}
                      onChange={(e) => setSavingsDepositForm({ ...savingsDepositForm, transactionRef: e.target.value })}
                    />
                  </div>

                  <Input
                    label="Note / Remarks"
                    value={savingsDepositForm.note}
                    onChange={(e) => setSavingsDepositForm({ ...savingsDepositForm, note: e.target.value })}
                  />

                  <Button
                    type="submit"
                    disabled={submitting || !savingsDepositForm.accountId}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {submitting ? "Posting..." : "Post Backdated Deposit"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* TAB 6: SAVINGS WITHDRAWAL */}
          {activeTab === "savings-withdraw" && (
            <Card className="max-w-2xl">
              <CardHeader>
                <CardTitle className="text-base">Post Backdated Savings Withdrawal</CardTitle>
                <CardDescription>
                  Record a historical cash or bank withdrawal from an active member savings account (subject to available balance and minimum balance rules).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSavingsWithdraw} className="space-y-4">
                  <Select
                    label="Savings Account *"
                    required
                    value={savingsWithdrawForm.accountId}
                    onChange={(e) => setSavingsWithdrawForm({ ...savingsWithdrawForm, accountId: e.target.value })}
                  >
                    {savingsAccounts.length === 0 && <option value="">No active savings accounts</option>}
                    {savingsAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.accountNumber} — {acc.customer.fullName} (Bal: ₹{Number(acc.balance).toFixed(2)})
                      </option>
                    ))}
                  </Select>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Withdrawal Date (Business Date) *"
                      type="date"
                      required
                      value={savingsWithdrawForm.businessDate}
                      onChange={(e) => setSavingsWithdrawForm({ ...savingsWithdrawForm, businessDate: e.target.value })}
                    />
                    <Input
                      label="Amount (₹) *"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={savingsWithdrawForm.amount}
                      onChange={(e) => setSavingsWithdrawForm({ ...savingsWithdrawForm, amount: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4">
                    <Input
                      label="Voucher / Ref Number *"
                      required
                      value={savingsWithdrawForm.transactionRef}
                      onChange={(e) => setSavingsWithdrawForm({ ...savingsWithdrawForm, transactionRef: e.target.value })}
                    />
                  </div>

                  <Input
                    label="Note / Remarks"
                    value={savingsWithdrawForm.note}
                    onChange={(e) => setSavingsWithdrawForm({ ...savingsWithdrawForm, note: e.target.value })}
                  />

                  <Button
                    type="submit"
                    disabled={submitting || !savingsWithdrawForm.accountId}
                    className="w-full bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {submitting ? "Posting..." : "Post Backdated Withdrawal"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* TAB 7: OPEN RD / FD */}
          {activeTab === "td-open" && (
            <Card className="max-w-2xl">
              <CardHeader>
                <CardTitle className="text-base">Open Backdated RD / FD Account</CardTitle>
                <CardDescription>
                  Aligned with current FD &amp; RD account opening rules. For FD, enter Capital and Maturity Amount directly (no interest rate % needed). For RD, installments and maturity projection follow the RD scheme.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleOpenTermDeposit} className="space-y-4">
                  {/* Deposit Type Toggle */}
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                    {(["FD", "RD"] as const).map((type) => {
                      const active = tdOpenForm.depositType === type;
                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={() => {
                            const nextProd = type === "FD" ? fdProducts[0] : rdProducts[0];
                            const nextMonths = String(nextProd?.termMonths || 12);
                            setTdOpenForm((f) => ({
                              ...f,
                              depositType: type,
                              productId: nextProd?.id || "",
                              accountNumber: makeRef(type),
                              principal: "",
                              maturityAmount: "",
                              termMonths: nextMonths,
                              interestRate: type === "RD" ? nextProd?.interestRate || "7.0000" : "0.0000",
                              maturityDate: addMonthsIso(
                                f.depositDate,
                                Math.max(1, parseInt(nextMonths, 10) || 12)
                              ),
                            }));
                          }}
                          className={`py-2 px-3 rounded-md text-xs font-bold transition ${
                            active
                              ? "bg-white text-blue-700 shadow-sm"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {type === "FD" ? "FD — Fixed Deposit" : "RD — Recurring Deposit"}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Select
                      label="Customer *"
                      required
                      value={tdOpenForm.customerId}
                      onChange={(e) => setTdOpenForm({ ...tdOpenForm, customerId: e.target.value })}
                    >
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.fullName} ({c.customerCode})
                        </option>
                      ))}
                    </Select>
                    <Input
                      label="Account / Certificate # *"
                      required
                      value={tdOpenForm.accountNumber}
                      onChange={(e) => setTdOpenForm({ ...tdOpenForm, accountNumber: e.target.value })}
                    />
                  </div>

                  {tdOpenForm.depositType === "RD" && (
                    <Select
                      label="RD Scheme *"
                      required
                      value={tdOpenForm.productId}
                      onChange={(e) => {
                        const prod = rdProducts.find((p) => p.id === e.target.value);
                        const nextMonths = String(prod?.termMonths || tdOpenForm.termMonths || 12);
                        setTdOpenForm({
                          ...tdOpenForm,
                          productId: e.target.value,
                          termMonths: nextMonths,
                          interestRate: prod?.interestRate || "7.0000",
                          maturityDate: addMonthsIso(
                            tdOpenForm.depositDate,
                            Math.max(1, parseInt(nextMonths, 10) || 12)
                          ),
                        });
                      }}
                    >
                      {rdProducts.length === 0 && <option value="">No active RD schemes configured</option>}
                      {rdProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.interestRate}% • {p.termMonths} Mo)
                        </option>
                      ))}
                    </Select>
                  )}

                  {tdOpenForm.depositType === "FD" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Input
                        label="Capital Amount (₹) *"
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        placeholder="e.g. 50000"
                        value={tdOpenForm.principal}
                        onChange={(e) => setTdOpenForm({ ...tdOpenForm, principal: e.target.value })}
                      />
                      <Input
                        label="Maturity Amount (₹) *"
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        placeholder="e.g. 56000"
                        value={tdOpenForm.maturityAmount}
                        onChange={(e) => setTdOpenForm({ ...tdOpenForm, maturityAmount: e.target.value })}
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Input
                        label="Monthly Installment (₹) *"
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        placeholder="e.g. 1000"
                        value={tdOpenForm.principal}
                        onChange={(e) => setTdOpenForm({ ...tdOpenForm, principal: e.target.value })}
                      />
                      <Input
                        label="Scheme Interest Rate (%)"
                        type="number"
                        step="0.01"
                        min="0"
                        value={tdOpenForm.interestRate}
                        onChange={(e) => setTdOpenForm({ ...tdOpenForm, interestRate: e.target.value })}
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Input
                      label={tdOpenForm.depositType === "FD" ? "Deposit / Start Date *" : "Start Date *"}
                      type="date"
                      required
                      value={tdOpenForm.depositDate}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        setTdOpenForm({
                          ...tdOpenForm,
                          depositDate: nextDate,
                          maturityDate: addMonthsIso(
                            nextDate,
                            Math.max(1, parseInt(tdOpenForm.termMonths || "12", 10) || 12)
                          ),
                        });
                      }}
                    />
                    <Input
                      label="Time Period (Months) *"
                      type="number"
                      min="1"
                      max="240"
                      required
                      value={tdOpenForm.termMonths}
                      onChange={(e) => {
                        const nextMonths = e.target.value;
                        setTdOpenForm({
                          ...tdOpenForm,
                          termMonths: nextMonths,
                          maturityDate: addMonthsIso(
                            tdOpenForm.depositDate,
                            Math.max(1, parseInt(nextMonths || "12", 10) || 12)
                          ),
                        });
                      }}
                    />
                    {tdOpenForm.depositType === "FD" ? (
                      <Input
                        label="Maturity Date *"
                        type="date"
                        required
                        value={tdOpenForm.maturityDate}
                        onChange={(e) => setTdOpenForm({ ...tdOpenForm, maturityDate: e.target.value })}
                      />
                    ) : (
                      <Input
                        label="Maturity Date (Auto)"
                        disabled
                        value={computedTdMaturityDate}
                      />
                    )}
                  </div>

                  {tdOpenForm.depositType === "RD" && rdProjectedSummary && (
                    <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 grid grid-cols-3 gap-2">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-blue-700 block">Total Deposits</span>
                        <span className="font-mono font-bold">₹{Number(rdProjectedSummary.totalDeposit).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-blue-700 block">Est. Interest ({rdProjectedSummary.rate}%)</span>
                        <span className="font-mono font-bold">₹{Number(rdProjectedSummary.estInterest).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-blue-700 block">Projected Maturity</span>
                        <span className="font-mono font-bold text-emerald-700">₹{Number(rdProjectedSummary.projectedMaturity).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Nominee Name (Optional)"
                      value={tdOpenForm.nomineeName}
                      onChange={(e) => setTdOpenForm({ ...tdOpenForm, nomineeName: e.target.value })}
                    />
                    <Input
                      label="Nominee Relation (Optional)"
                      value={tdOpenForm.nomineeRelation}
                      onChange={(e) => setTdOpenForm({ ...tdOpenForm, nomineeRelation: e.target.value })}
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting || (tdOpenForm.depositType === "RD" && rdProducts.length === 0)}
                    className="w-full"
                  >
                    {submitting ? "Opening..." : `Open Backdated ${tdOpenForm.depositType} Account`}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* TAB 8: RD INSTALLMENT & RD/FD CLOSURE */}
          {activeTab === "td-ops" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Pay Backdated RD Installment</CardTitle>
                  <CardDescription>
                    Record previous recurring deposit installments on their historical collection date.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handlePayRdInstallment} className="space-y-4">
                    <Select
                      label="Active RD Account *"
                      required
                      value={rdPayForm.accountId}
                      onChange={(e) => {
                        const acc = activeRdAccounts.find((a) => a.id === e.target.value);
                        const nextInst = acc?.rdInstallments[0];
                        setRdPayForm({
                          ...rdPayForm,
                          accountId: e.target.value,
                          installmentNumber: String(nextInst?.installmentNumber || 1),
                          amount: nextInst?.amountDue || acc?.principal || "",
                        });
                      }}
                    >
                      {activeRdAccounts.length === 0 && <option value="">No active RD accounts</option>}
                      {activeRdAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountNumber} — {acc.customer.fullName} (Bal: ₹{Number(acc.currentBalance).toFixed(2)})
                        </option>
                      ))}
                    </Select>

                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="Installment # *"
                        type="number"
                        min="1"
                        required
                        value={rdPayForm.installmentNumber}
                        onChange={(e) => setRdPayForm({ ...rdPayForm, installmentNumber: e.target.value })}
                      />
                      <Input
                        label="Amount (₹) *"
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        value={rdPayForm.amount}
                        onChange={(e) => setRdPayForm({ ...rdPayForm, amount: e.target.value })}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="Payment Date *"
                        type="date"
                        required
                        value={rdPayForm.businessDate}
                        onChange={(e) => setRdPayForm({ ...rdPayForm, businessDate: e.target.value })}
                      />
                    </div>

                    <Input
                      label="Receipt Reference"
                      value={rdPayForm.transactionRef}
                      onChange={(e) => setRdPayForm({ ...rdPayForm, transactionRef: e.target.value })}
                    />

                    <Button
                      type="submit"
                      disabled={submitting || !rdPayForm.accountId}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      {submitting ? "Posting..." : "Post Backdated RD Installment"}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Backdated RD / FD Payout or Closure</CardTitle>
                  <CardDescription>
                    Record a previous maturity payout or premature closure on its actual historical date.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCloseTermDeposit} className="space-y-4">
                    <Select
                      label="Active FD / RD Account *"
                      required
                      value={tdCloseForm.accountId}
                      onChange={(e) => setTdCloseForm({ ...tdCloseForm, accountId: e.target.value })}
                    >
                      {termDeposits.length === 0 && <option value="">No active FD/RD accounts</option>}
                      {termDeposits.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          [{acc.product.productType}] {acc.accountNumber} — {acc.customer.fullName} (Bal: ₹{Number(acc.currentBalance).toFixed(2)})
                        </option>
                      ))}
                    </Select>

                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        label="Closure Type *"
                        value={tdCloseForm.action}
                        onChange={(e) =>
                          setTdCloseForm({
                            ...tdCloseForm,
                            action: e.target.value as "PAYOUT" | "PREMATURE_CLOSE",
                          })
                        }
                      >
                        <option value="PAYOUT">Maturity Payout</option>
                        <option value="PREMATURE_CLOSE">Premature Closure</option>
                      </Select>
                      <Input
                        label="Payout / Closure Date *"
                        type="date"
                        required
                        value={tdCloseForm.businessDate}
                        onChange={(e) => setTdCloseForm({ ...tdCloseForm, businessDate: e.target.value })}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="Override Payout Amount (₹)"
                        type="number"
                        step="0.01"
                        min="0.01"
                        placeholder="Optional (auto if blank)"
                        value={tdCloseForm.amount}
                        onChange={(e) => setTdCloseForm({ ...tdCloseForm, amount: e.target.value })}
                      />
                    </div>

                    {tdCloseForm.action === "PREMATURE_CLOSE" && (
                      <Input
                        label="Closure Reason *"
                        required
                        value={tdCloseForm.reason}
                        onChange={(e) => setTdCloseForm({ ...tdCloseForm, reason: e.target.value })}
                      />
                    )}

                    <Button
                      type="submit"
                      disabled={submitting || !tdCloseForm.accountId}
                      className="w-full bg-rose-600 hover:bg-rose-700 text-white"
                    >
                      {submitting ? "Processing..." : tdCloseForm.action === "PAYOUT" ? "Post Backdated Maturity Payout" : "Post Backdated Premature Closure"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 9: INTERNAL CASH / BANK TRANSFER */}
          {activeTab === "transfers" && (
            <Card className="max-w-2xl">
              <CardHeader>
                <CardTitle className="text-base">Post Backdated Internal Cash / Bank Transfer</CardTitle>
                <CardDescription>
                  Record previous transfers between cash drawers and bank accounts on their actual business date.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleInternalTransfer} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Select
                      label="From Account *"
                      required
                      value={transferForm.fromCashAccountId}
                      onChange={(e) => setTransferForm({ ...transferForm, fromCashAccountId: e.target.value })}
                    >
                      {cashAccounts.map((ca) => (
                        <option key={ca.id} value={ca.id}>
                          {ca.name} ({ca.code}) — {ca.accountType}
                        </option>
                      ))}
                    </Select>
                    <Select
                      label="To Account *"
                      required
                      value={transferForm.toCashAccountId}
                      onChange={(e) => setTransferForm({ ...transferForm, toCashAccountId: e.target.value })}
                    >
                      {cashAccounts.map((ca) => (
                        <option key={ca.id} value={ca.id}>
                          {ca.name} ({ca.code}) — {ca.accountType}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Transfer Date (Business Date) *"
                      type="date"
                      required
                      value={transferForm.businessDate}
                      onChange={(e) => setTransferForm({ ...transferForm, businessDate: e.target.value })}
                    />
                    <Input
                      label="Amount (₹) *"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={transferForm.amount}
                      onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })}
                    />
                  </div>

                  <Input
                    label="Description"
                    value={transferForm.description}
                    onChange={(e) => setTransferForm({ ...transferForm, description: e.target.value })}
                  />

                  <Button type="submit" disabled={submitting} className="w-full">
                    {submitting ? "Posting..." : "Post Backdated Transfer"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Session Activity Log */}
      {sessionLog.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <History className="h-4 w-4 text-slate-600" />
              Backdated Entries Posted This Session ({sessionLog.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {sessionLog.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Badge variant="success" className="text-[10px] shrink-0">
                    {entry.type}
                  </Badge>
                  <span className="font-mono text-blue-700 font-semibold shrink-0">
                    {entry.businessDate}
                  </span>
                  <span className="text-slate-700 truncate">{entry.summary}</span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono shrink-0">{entry.createdAt}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

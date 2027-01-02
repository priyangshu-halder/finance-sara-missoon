"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { getTodayBusinessDate } from "@/lib/dates/dates";
import { printElementById } from "@/lib/print/print-element";
import {
  Wallet,
  PlusCircle,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  X,
  CreditCard,
  Building,
  Calendar,
  Check,
  Clock,
  Printer,
  FileText,
  User,
  ShieldCheck,
  Award,
  ChevronRight,
  DollarSign,
  TrendingUp,
  RefreshCw,
  ArrowRight,
  Layers,
  Settings,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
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

interface SavingsAccountOption {
  id: string;
  accountNumber: string;
  customerId: string;
  customer: { fullName: string };
  balance: string;
}

interface DepositProductItem {
  id: string;
  code: string;
  name: string;
  productType: "FD" | "RD" | string;
  interestRate: string;
  interestMethod?: string;
  termMonths: number;
  minPrincipal?: string;
  maxPrincipal?: string;
  prematurePenaltyRate?: string;
  installmentFrequency?: string;
  status: string;
}

interface RdInstallmentItem {
  id: string;
  installmentNumber: number;
  dueDate: string;
  amountDue: string;
  amountPaid: string;
  status: "PENDING" | "PAID" | "MISSED";
  paidAt: string | null;
  receiptNumber: string | null;
}

interface InterestPostingItem {
  id: string;
  accrualPeriod: string;
  calculationDate: string;
  interestAmount: string;
  rateApplied: string;
  balanceBasis: string;
  status: string;
}

interface TermDepositAccountItem {
  id: string;
  accountNumber: string;
  principal: string;
  currentBalance: string;
  interestRate: string;
  depositDate: string;
  maturityDate: string;
  projectedMaturityValue: string;
  payoutInstruction: string;
  nomineeName?: string | null;
  nomineeRelation?: string | null;
  status: string;
  closureDate?: string | null;
  closureAmount?: string | null;
  closureReason?: string | null;
  customer: CustomerItem;
  product: DepositProductItem;
  rdInstallments?: RdInstallmentItem[];
  interestPostings?: InterestPostingItem[];
  _count?: { rdInstallments: number; interestPostings: number };
}

interface CompanyInfo {
  companyName: string;
  companyLogo?: string | null;
  companyAddress?: string;
  phoneNumber?: string;
  officialEmail?: string;
  companyRegistrationDetails?: string;
}

interface MaturityPayoutRequestItem {
  id: string;
  accountId: string;
  accountNumber: string;
  productType: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  principal: string;
  currentBalance: string;
  maturityDate: string;
  projectedMaturityValue: string;
  payoutAmount: string;
  payoutDate: string;
  destination: "CASH" | "SAVINGS";
  cashAccountId: string | null;
  cashAccountLabel: string | null;
  savingsAccountId: string | null;
  savingsAccountNumber: string | null;
  note: string | null;
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
  makerId: string | null;
  makerName: string;
  requestedAt: string;
  checkerId: string | null;
  checkerName: string | null;
  reviewedAt: string | null;
  reviewComments: string | null;
  closureJournalEntryId: string | null;
}

interface DepositsClientProps {
  summary: {
    totalTermDepositBalance: string;
    totalAccounts: number;
    activeFdCount: number;
    activeRdCount: number;
    maturedCount: number;
  };
  products: DepositProductItem[];
  accounts: TermDepositAccountItem[];
  savingsAccounts: SavingsAccountOption[];
  customers: CustomerItem[];
  cashAccounts: CashAccountItem[];
  payoutRequests: MaturityPayoutRequestItem[];
  companyInfo: CompanyInfo;
  currentUserRole: string;
  currentUserId: string;
  isAdmin: boolean;
  canRequestMaturityPayout: boolean;
  canApproveMaturityPayout: boolean;
}

function isFdProduct(productType: string): boolean {
  return productType === "FD" || productType === "FIXED_DEPOSIT";
}

function computeMaturityDate(depositDate: string, termMonths: number): string {
  const parts = depositDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return depositDate;
  const [year, month, day] = parts;
  const months = termMonths > 0 ? termMonths : 1;
  const targetYear = year + Math.floor((month - 1 + months) / 12);
  const targetMonth = ((month - 1 + months) % 12) + 1;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDay);
  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

function computeMonthsBetween(startDate: string, endDate: string): number {
  const s = startDate.split("-").map(Number);
  const e = endDate.split("-").map(Number);
  if (s.length !== 3 || e.length !== 3 || s.some(isNaN) || e.some(isNaN)) return 12;
  const diff = (e[0] - s[0]) * 12 + (e[1] - s[1]);
  return diff > 0 ? diff : 1;
}

function numberToWords(num: number): string {
  if (isNaN(num) || num <= 0) return "Zero Rupees Only";
  const a = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  function inWords(n: number): string {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? " " + a[n % 10] : "");
    if (n < 1000) return a[Math.floor(n / 100)] + " Hundred" + (n % 100 !== 0 ? " and " + inWords(n % 100) : "");
    if (n < 100000) return inWords(Math.floor(n / 1000)) + " Thousand" + (n % 1000 !== 0 ? " " + inWords(n % 1000) : "");
    if (n < 10000000) return inWords(Math.floor(n / 100000)) + " Lakh" + (n % 100000 !== 0 ? " " + inWords(n % 100000) : "");
    return inWords(Math.floor(n / 10000000)) + " Crore" + (n % 10000000 !== 0 ? " " + inWords(n % 10000000) : "");
  }

  const integerPart = Math.floor(num);
  return inWords(integerPart) + " Rupees Only";
}

export function DepositsClient({
  summary,
  products: initialProducts,
  accounts,
  savingsAccounts,
  customers,
  cashAccounts,
  payoutRequests,
  companyInfo,
  currentUserRole,
  currentUserId,
  isAdmin,
  canRequestMaturityPayout,
  canApproveMaturityPayout,
}: DepositsClientProps) {
  const router = useRouter();

  // Keep state for deposit products/schemes
  const [productsList, setProductsList] = useState<DepositProductItem[]>(initialProducts);

  // Exactly 3 tabs: RD, FD, withdraw
  const [activeTab, setActiveTab] = useState<"RD" | "FD" | "withdraw">("RD");

  // Loading & status banners
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // ----------------------------------------------------
  // TAB 1: RECURRING DEPOSIT (RD) STATE
  // ----------------------------------------------------
  const [rdCustomerSearch, setRdCustomerSearch] = useState("");
  const [rdFilterStatus, setRdFilterStatus] = useState<"ALL" | "WITH_RD" | "WITHOUT_RD">("ALL");
  const [selectedRdCustomer, setSelectedRdCustomer] = useState<CustomerItem | null>(null);
  const [selectedRdAccountId, setSelectedRdAccountId] = useState<string | null>(null);
  const [showIssueNewRdForm, setShowIssueNewRdForm] = useState(false);

  // New RD Issue Form state
  const rdProducts = useMemo(() => {
    return productsList.filter((p) => p.productType === "RD" || p.productType === "RECURRING_DEPOSIT");
  }, [productsList]);

  const [newRdForm, setNewRdForm] = useState({
    monthlyDeposit: "1000",
    termMonths: 12,
    startDate: new Date().toISOString().slice(0, 10),
  });

  // RD Installment Customization in Table (maker custom inputs per row)
  const [customDates, setCustomDates] = useState<Record<number, string>>({});
  const [customAmounts, setCustomAmounts] = useState<Record<number, string>>({});

  // RD Closing bar state
  const [rdClosingAmount, setRdClosingAmount] = useState("");
  const [rdClosingDate, setRdClosingDate] = useState(new Date().toISOString().slice(0, 10));
  const [rdClosingDestination, setRdClosingDestination] = useState<"CASH" | "SAVINGS">("CASH");
  const [rdClosingSavingsId, setRdClosingSavingsId] = useState("");
  const [rdClosingCashId] = useState(
    cashAccounts.find((c) => c.accountType === "CASH")?.id || cashAccounts[0]?.id || ""
  );

  // ----------------------------------------------------
  // TAB 2: FIXED DEPOSIT (FD) CERTIFICATE STATE
  // ----------------------------------------------------
  const [fdCustomerSearch, setFdCustomerSearch] = useState("");
  const [fdFilterStatus, setFdFilterStatus] = useState<"ALL" | "WITH_FD" | "WITHOUT_FD">("ALL");
  const [showActiveFds, setShowActiveFds] = useState(false);
  const [selectedFdCustomer, setSelectedFdCustomer] = useState<CustomerItem | null>(null);
  const [selectedFdAccountId, setSelectedFdAccountId] = useState<string | null>(null);
  const [isFdApproved, setIsFdApproved] = useState(false);

  const fdProducts = useMemo(() => {
    return productsList.filter((p) => isFdProduct(p.productType));
  }, [productsList]);

  const getDefaultFdForm = () => {
    const today = new Date().toISOString().slice(0, 10);
    return {
      principalAmount: "50000",
      termMonths: 12,
      maturityAmount: "50000",
      nomineeName: "",
      nomineeRelation: "Spouse",
      depositDate: today,
      maturityDate: computeMaturityDate(today, 12),
      cashAccountId: cashAccounts[0]?.id || "",
    };
  };

  // Manual FD Certificate inputs (capital, time period, and maturity amount are all manually controlled)
  const [fdCertForm, setFdCertForm] = useState(getDefaultFdForm);

  const handleFdTermChange = (monthsVal: string) => {
    const m = Math.max(1, parseInt(monthsVal, 10) || 1);
    setFdCertForm((prev) => ({
      ...prev,
      termMonths: m,
      maturityDate: computeMaturityDate(prev.depositDate, m),
    }));
  };

  const handleFdDepositDateChange = (dateVal: string) => {
    setFdCertForm((prev) => ({
      ...prev,
      depositDate: dateVal,
      maturityDate: dateVal ? computeMaturityDate(dateVal, prev.termMonths) : prev.maturityDate,
    }));
  };

  // RD Scheme Management Modal State
  const [isSchemeModalOpen, setIsSchemeModalOpen] = useState(false);
  const [editingScheme, setEditingScheme] = useState<DepositProductItem | null>(null);
  const [schemeForm, setSchemeForm] = useState({
    name: "",
    code: "",
    productType: "RD" as "FD" | "RD",
    interestRate: "7.00",
    interestMethod: "SIMPLE",
    termMonths: 12,
    minPrincipal: "100",
    maxPrincipal: "1000000",
    prematurePenaltyRate: "1.00",
    installmentFrequency: "MONTHLY",
    status: "ACTIVE",
  });

  const openCreateSchemeModal = (type: "FD" | "RD" = "RD") => {
    setEditingScheme(null);
    setSchemeForm({
      name: "Standard Recurring Deposit",
      code: `${type}-${Date.now().toString().slice(-6)}`,
      productType: "RD",
      interestRate: "7.00",
      interestMethod: "SIMPLE",
      termMonths: 12,
      minPrincipal: "100",
      maxPrincipal: "1000000",
      prematurePenaltyRate: "1.00",
      installmentFrequency: "MONTHLY",
      status: "ACTIVE",
    });
    setIsSchemeModalOpen(true);
  };

  const openEditSchemeModal = (prod: DepositProductItem) => {
    setEditingScheme(prod);
    setSchemeForm({
      name: prod.name,
      code: prod.code,
      productType: "RD",
      interestRate: prod.interestRate,
      interestMethod: prod.interestMethod || "SIMPLE",
      termMonths: prod.termMonths,
      minPrincipal: prod.minPrincipal || "100",
      maxPrincipal: prod.maxPrincipal || "1000000",
      prematurePenaltyRate: prod.prematurePenaltyRate || "1.00",
      installmentFrequency: prod.installmentFrequency || "MONTHLY",
      status: prod.status || "ACTIVE",
    });
    setIsSchemeModalOpen(true);
  };

  const handleSaveScheme = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (editingScheme) {
        const res = await fetch(`/api/term-deposits/products/${editingScheme.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: schemeForm.name.trim(),
            interestRate: parseFloat(schemeForm.interestRate).toFixed(4),
            interestMethod: schemeForm.interestMethod,
            termMonths: Number(schemeForm.termMonths),
            minPrincipal: parseFloat(schemeForm.minPrincipal).toFixed(4),
            maxPrincipal: parseFloat(schemeForm.maxPrincipal).toFixed(4),
            prematurePenaltyRate: parseFloat(schemeForm.prematurePenaltyRate).toFixed(4),
            installmentFrequency: schemeForm.installmentFrequency,
            status: schemeForm.status,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error?.message || "Failed to update deposit scheme");
        }

        setProductsList((prev) =>
          prev.map((p) => (p.id === editingScheme.id ? { ...p, ...data } : p))
        );

        setSuccessMsg(`Deposit scheme "${data.name}" updated successfully!`);
      } else {
        const res = await fetch("/api/term-deposits/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: schemeForm.code.trim().toUpperCase(),
            name: schemeForm.name.trim(),
            productType: schemeForm.productType,
            interestRate: parseFloat(schemeForm.interestRate).toFixed(4),
            interestMethod: schemeForm.interestMethod,
            termMonths: Number(schemeForm.termMonths),
            minPrincipal: parseFloat(schemeForm.minPrincipal).toFixed(4),
            maxPrincipal: parseFloat(schemeForm.maxPrincipal).toFixed(4),
            prematurePenaltyRate: parseFloat(schemeForm.prematurePenaltyRate).toFixed(4),
            installmentFrequency: schemeForm.installmentFrequency,
            status: schemeForm.status,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error?.message || "Failed to create deposit scheme");
        }

        setProductsList((prev) => [data, ...prev]);

        setSuccessMsg(`New deposit scheme "${data.name}" created successfully!`);
      }

      setIsSchemeModalOpen(false);
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  // ----------------------------------------------------
  // TAB 3: WITHDRAW / SETTLEMENT DESK STATE
  // ----------------------------------------------------
  const [withdrawSearch, setWithdrawSearch] = useState("");
  const [selectedWithdrawCustomer, setSelectedWithdrawCustomer] = useState<CustomerItem | null>(null);
  const [selectedWithdrawAccountId, setSelectedWithdrawAccountId] = useState<string | null>(null);
  const [withdrawMode, setWithdrawMode] = useState<"MATURITY" | "PREMATURE">("MATURITY");
  const [withdrawPayoutAmount, setWithdrawPayoutAmount] = useState("");
  const [withdrawDate, setWithdrawDate] = useState(new Date().toISOString().slice(0, 10));
  const [withdrawDestination, setWithdrawDestination] = useState<"CASH" | "SAVINGS">("CASH");
  const [withdrawCashId] = useState(
    cashAccounts.find((c) => c.accountType === "CASH")?.id || cashAccounts[0]?.id || ""
  );
  const [withdrawSavingsId, setWithdrawSavingsId] = useState("");
  const [prematureReason, setPrematureReason] = useState("Customer requested premature closure");
  const [payoutRequestFilter, setPayoutRequestFilter] = useState<
    "ALL" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED"
  >("ALL");
  const [reviewingPayoutRequest, setReviewingPayoutRequest] =
    useState<MaturityPayoutRequestItem | null>(null);
  const [reviewComments, setReviewComments] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isReviewActionLoading, setIsReviewActionLoading] = useState(false);

  const pendingPayoutRequestByAccountId = useMemo(() => {
    const map = new Map<string, MaturityPayoutRequestItem>();
    for (const req of payoutRequests) {
      if (req.status === "PENDING_APPROVAL") {
        map.set(req.accountId, req);
      }
    }
    return map;
  }, [payoutRequests]);

  const pendingPayoutCount = useMemo(
    () => payoutRequests.filter((r) => r.status === "PENDING_APPROVAL").length,
    [payoutRequests]
  );

  const filteredPayoutRequests = useMemo(() => {
    if (payoutRequestFilter === "ALL") return payoutRequests;
    return payoutRequests.filter((r) => r.status === payoutRequestFilter);
  }, [payoutRequests, payoutRequestFilter]);

  // ----------------------------------------------------
  // FILTERED CUSTOMERS LISTS
  // ----------------------------------------------------
  const filteredRdCustomers = useMemo(() => {
    return customers.filter((c) => {
      const matchesSearch =
        c.fullName.toLowerCase().includes(rdCustomerSearch.toLowerCase()) ||
        c.customerCode.toLowerCase().includes(rdCustomerSearch.toLowerCase()) ||
        c.phone.includes(rdCustomerSearch);

      const hasActiveRd = accounts.some(
        (a) => a.customer.id === c.id && a.product.productType === "RD" && a.status === "ACTIVE"
      );

      if (rdFilterStatus === "WITH_RD") return matchesSearch && hasActiveRd;
      if (rdFilterStatus === "WITHOUT_RD") return matchesSearch && !hasActiveRd;
      return matchesSearch;
    });
  }, [customers, accounts, rdCustomerSearch, rdFilterStatus]);

  const activeFdAccounts = useMemo(() => {
    return accounts.filter(
      (a) => isFdProduct(a.product.productType) && a.status === "ACTIVE"
    );
  }, [accounts]);

  const filteredActiveFdAccounts = useMemo(() => {
    const query = fdCustomerSearch.trim().toLowerCase();
    if (!query) return activeFdAccounts;
    return activeFdAccounts.filter(
      (a) =>
        a.accountNumber.toLowerCase().includes(query) ||
        a.customer.fullName.toLowerCase().includes(query) ||
        a.customer.customerCode.toLowerCase().includes(query) ||
        a.customer.phone.includes(query)
    );
  }, [activeFdAccounts, fdCustomerSearch]);

  const filteredFdCustomers = useMemo(() => {
    const query = fdCustomerSearch.trim().toLowerCase();
    return customers.filter((c) => {
      const matchesCustomer =
        !query ||
        c.fullName.toLowerCase().includes(query) ||
        c.customerCode.toLowerCase().includes(query) ||
        c.phone.includes(query) ||
        activeFdAccounts.some(
          (a) => a.customer.id === c.id && a.accountNumber.toLowerCase().includes(query)
        );

      const hasActiveFd = activeFdAccounts.some((a) => a.customer.id === c.id);

      if (fdFilterStatus === "WITH_FD") return matchesCustomer && hasActiveFd;
      if (fdFilterStatus === "WITHOUT_FD") return matchesCustomer && !hasActiveFd;
      return matchesCustomer;
    });
  }, [customers, activeFdAccounts, fdCustomerSearch, fdFilterStatus]);

  const filteredWithdrawCustomers = useMemo(() => {
    return customers.filter((c) => {
      const matchesSearch =
        c.fullName.toLowerCase().includes(withdrawSearch.toLowerCase()) ||
        c.customerCode.toLowerCase().includes(withdrawSearch.toLowerCase()) ||
        c.phone.includes(withdrawSearch);

      const hasDepositAccount = accounts.some(
        (a) => a.customer.id === c.id && a.status === "ACTIVE"
      );

      return matchesSearch && hasDepositAccount;
    });
  }, [customers, accounts, withdrawSearch]);

  // Selected RD Account
  const customerRdAccounts = useMemo(() => {
    if (!selectedRdCustomer) return [];
    return accounts.filter(
      (a) =>
        a.customer.id === selectedRdCustomer.id &&
        (a.product.productType === "RD" || a.product.productType === "RECURRING_DEPOSIT")
    );
  }, [selectedRdCustomer, accounts]);

  const activeRdAccount = useMemo(() => {
    if (!customerRdAccounts.length) return null;
    if (selectedRdAccountId) {
      return customerRdAccounts.find((a) => a.id === selectedRdAccountId) || customerRdAccounts[0];
    }
    return customerRdAccounts[0];
  }, [customerRdAccounts, selectedRdAccountId]);

  // Selected FD Account
  const customerFdAccounts = useMemo(() => {
    if (!selectedFdCustomer) return [];
    return accounts.filter(
      (a) => a.customer.id === selectedFdCustomer.id && isFdProduct(a.product.productType)
    );
  }, [selectedFdCustomer, accounts]);

  const handleSelectFdAccount = (fd: TermDepositAccountItem) => {
    const cust = customers.find((c) => c.id === fd.customer.id) || fd.customer;
    setSelectedFdCustomer(cust);
    setSelectedFdAccountId(fd.id);
    setFdCertForm({
      principalAmount: fd.principal,
      termMonths: computeMonthsBetween(fd.depositDate, fd.maturityDate),
      maturityAmount: fd.projectedMaturityValue,
      nomineeName: fd.nomineeName || "",
      nomineeRelation: fd.nomineeRelation || "Spouse",
      depositDate: fd.depositDate,
      maturityDate: fd.maturityDate,
      cashAccountId: cashAccounts[0]?.id || "",
    });
    setIsFdApproved(true);
    setShowActiveFds(false);
  };

  const activeFdAccount = useMemo(() => {
    if (!customerFdAccounts.length) return null;
    if (selectedFdAccountId) {
      return customerFdAccounts.find((a) => a.id === selectedFdAccountId) || null;
    }
    return customerFdAccounts[0] || null;
  }, [customerFdAccounts, selectedFdAccountId]);

  // Selected Withdraw Account
  const customerWithdrawAccounts = useMemo(() => {
    if (!selectedWithdrawCustomer) return [];
    return accounts.filter(
      (a) => a.customer.id === selectedWithdrawCustomer.id && a.status === "ACTIVE"
    );
  }, [selectedWithdrawCustomer, accounts]);

  const activeWithdrawAccount = useMemo(() => {
    if (!customerWithdrawAccounts.length) return null;
    if (selectedWithdrawAccountId) {
      return (
        customerWithdrawAccounts.find((a) => a.id === selectedWithdrawAccountId) ||
        customerWithdrawAccounts[0]
      );
    }
    return customerWithdrawAccounts[0];
  }, [customerWithdrawAccounts, selectedWithdrawAccountId]);

  // ----------------------------------------------------
  // HANDLERS: RD ACTIONS
  // ----------------------------------------------------
  const handleIssueNewRd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRdCustomer) {
      setErrorMsg("Please select a customer first");
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const monthly = parseFloat(newRdForm.monthlyDeposit) || 1000;
      const months = parseInt(newRdForm.termMonths.toString(), 10) || 12;

      // Find best-matching RD product
      let prod =
        rdProducts.find(
          (p) =>
            monthly >= parseFloat(p.minPrincipal || "0") &&
            monthly <= parseFloat(p.maxPrincipal || "99999999")
        ) ||
        rdProducts[0] ||
        productsList.find((p) => p.productType === "RD" || p.productType === "RECURRING_DEPOSIT");

      if (!prod) {
        // Auto-provision standard RD scheme
        const autoRes = await fetch("/api/term-deposits/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: `RD-STD-${Date.now().toString().slice(-4)}`,
            name: "Standard Recurring Deposit Scheme",
            productType: "RD",
            interestRate: "7.0000",
            interestMethod: "SIMPLE",
            termMonths: months,
            minPrincipal: "100.0000",
            maxPrincipal: "1000000.0000",
            prematurePenaltyRate: "1.0000",
            installmentFrequency: "MONTHLY",
            status: "ACTIVE",
          }),
        });
        if (autoRes.ok) {
          prod = await autoRes.json();
          setProductsList((prev) => [prod!, ...prev]);
        }
      }

      if (!prod) {
        throw new Error("No Recurring Deposit scheme found. Please configure a deposit product first.");
      }

      const rate = parseFloat(prod?.interestRate || "7.0");

      // RD Maturity projection estimate
      const totalDeposit = monthly * months;
      const estInterest = (monthly * months * (months + 1) * (rate / 1200)) / 2;
      const projectedMaturity = (totalDeposit + estInterest).toFixed(2);

      const d = new Date(newRdForm.startDate);
      d.setMonth(d.getMonth() + months);
      const maturityDate = d.toISOString().slice(0, 10);

      const accNumber = `RD-${Date.now().toString().slice(-8)}-${Math.floor(100 + Math.random() * 900)}`;

      const res = await fetch("/api/term-deposits/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: selectedRdCustomer.id,
          productId: prod.id,
          accountNumber: accNumber,
          principal: monthly.toFixed(4),
          termMonths: months,
          interestRate: rate.toFixed(4),
          projectedMaturityValue: projectedMaturity,
          depositDate: newRdForm.startDate,
          maturityDate,
          payoutInstruction: "PAYOUT_TO_SAVINGS",
          cashAccountId: cashAccounts[0]?.id || undefined,
          status: "ACTIVE",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to issue new Recurring Deposit");
      }

      setSuccessMsg(`Recurring Deposit account #${data.accountNumber} successfully issued!`);
      setShowIssueNewRdForm(false);
      setSelectedRdAccountId(data.id);
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDepositRdInstallment = async (
    installmentNumber: number,
    defaultAmount: string,
    defaultDueDate: string
  ) => {
    if (!activeRdAccount) return;
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const amountToPay = customAmounts[installmentNumber] || defaultAmount;
    const dateToPay = customDates[installmentNumber] || getTodayBusinessDate();

    try {
      const res = await fetch(`/api/term-deposits/accounts/${activeRdAccount.id}/rd-installments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          installmentNumber,
          amount: parseFloat(amountToPay).toFixed(4),
          businessDate: dateToPay,
          transactionRef: `RD-PAY-${Date.now().toString().slice(-6)}`,
          cashAccountId: cashAccounts[0]?.id,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to record RD installment deposit");
      }

      setSuccessMsg(`Installment #${installmentNumber} of ₹${amountToPay} recorded successfully!`);
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCloseRd = async () => {
    if (!activeRdAccount) return;
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const payoutAmount = rdClosingAmount || activeRdAccount.projectedMaturityValue;
      const res = await fetch(`/api/term-deposits/accounts/${activeRdAccount.id}/payout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payoutAmount: parseFloat(payoutAmount).toFixed(4),
          payoutDate: rdClosingDate,
          cashAccountId: rdClosingDestination === "CASH" ? rdClosingCashId : undefined,
          savingsAccountId: rdClosingDestination === "SAVINGS" ? rdClosingSavingsId : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to close Recurring Deposit");
      }

      setSuccessMsg(`RD Account #${activeRdAccount.accountNumber} settled & closed with ₹${payoutAmount}!`);
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  // ----------------------------------------------------
  // HANDLERS: FD ACTIONS
  // ----------------------------------------------------
  const handleIssueFdCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFdCustomer) {
      setErrorMsg("Please select a customer first");
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const principalRaw = fdCertForm.principalAmount.trim();
      const maturityRaw = fdCertForm.maturityAmount.trim();
      const months = parseInt(fdCertForm.termMonths.toString(), 10);

      if (!principalRaw || isNaN(Number(principalRaw))) {
        throw new Error("Please enter a valid capital amount.");
      }
      if (!maturityRaw || isNaN(Number(maturityRaw))) {
        throw new Error("Please enter a valid maturity amount.");
      }
      if (!months || months < 1) {
        throw new Error("Please enter a valid time period in months.");
      }

      const principalDec = new Decimal(principalRaw);
      const maturityDec = new Decimal(maturityRaw);

      if (principalDec.lte(0)) {
        throw new Error("Capital amount must be greater than zero.");
      }
      if (maturityDec.lte(0)) {
        throw new Error("Maturity amount must be greater than zero.");
      }

      let prod =
        fdProducts[0] ||
        productsList.find((p) => p.productType === "FD" || p.productType === "FIXED_DEPOSIT");

      if (!prod) {
        // Silently ensure a backing FD record exists (no scheme or % return shown in FD UI)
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
          prod = await autoRes.json();
          setProductsList((prev) => [prod!, ...prev]);
        }
      }

      if (!prod) {
        throw new Error("Unable to initialize Fixed Deposit configuration.");
      }

      const accNumber = `FD-${Date.now().toString().slice(-8)}-${Math.floor(100 + Math.random() * 900)}`;

      const res = await fetch("/api/term-deposits/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: selectedFdCustomer.id,
          productId: prod.id,
          accountNumber: accNumber,
          principal: principalDec.toFixed(4),
          termMonths: months,
          interestRate: "0.0000",
          projectedMaturityValue: maturityDec.toFixed(4),
          depositDate: fdCertForm.depositDate,
          maturityDate: fdCertForm.maturityDate,
          payoutInstruction: "PAYOUT_TO_SAVINGS",
          nomineeName: fdCertForm.nomineeName?.trim() || undefined,
          nomineeRelation: fdCertForm.nomineeRelation?.trim() || undefined,
          cashAccountId: fdCertForm.cashAccountId || cashAccounts[0]?.id || undefined,
          status: "ACTIVE",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to issue FD certificate");
      }

      setSuccessMsg(`FD Certificate #${data.accountNumber} successfully generated and registered!`);
      setSelectedFdAccountId(data.id);
      setIsFdApproved(true);
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  // ----------------------------------------------------
  // HANDLERS: WITHDRAW / SETTLEMENT DESK
  // ----------------------------------------------------
  const handleExecuteWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWithdrawAccount) {
      setErrorMsg("Please select an active term deposit account to withdraw");
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (withdrawMode === "MATURITY") {
        const payoutRaw = withdrawPayoutAmount || activeWithdrawAccount.projectedMaturityValue;
        const payoutDec = new Decimal(payoutRaw);
        if (payoutDec.lte(0)) {
          throw new Error("Maturity payout amount must be greater than zero");
        }
        if (withdrawDestination === "SAVINGS" && !withdrawSavingsId) {
          throw new Error("Please select a savings account for payout");
        }

        const res = await fetch("/api/term-deposits/payout-requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accountId: activeWithdrawAccount.id,
            payoutAmount: payoutDec.toFixed(4),
            payoutDate: withdrawDate,
            cashAccountId: withdrawDestination === "CASH" ? withdrawCashId || undefined : undefined,
            savingsAccountId: withdrawDestination === "SAVINGS" ? withdrawSavingsId : undefined,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error?.message || "Failed to submit maturity payout request");
        }

        setSuccessMsg(
          `Maturity payout request of ₹${Number(payoutDec.toFixed(2)).toLocaleString("en-IN")} for account #${activeWithdrawAccount.accountNumber} submitted for checker approval. No funds have been disbursed yet.`
        );
      } else {
        // Premature withdrawal
        const closureAmt = withdrawPayoutAmount || activeWithdrawAccount.currentBalance;
        const res = await fetch(`/api/term-deposits/accounts/${activeWithdrawAccount.id}/premature-close`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            closureDate: withdrawDate,
            closureAmount: parseFloat(closureAmt).toFixed(4),
            cashAccountId: withdrawDestination === "CASH" ? withdrawCashId : undefined,
            savingsAccountId: withdrawDestination === "SAVINGS" ? withdrawSavingsId : undefined,
            reason: prematureReason || "Premature withdrawal requested by customer",
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error?.message || "Failed to process premature withdrawal");
        }

        setSuccessMsg(`Premature withdrawal of ₹${closureAmt} settled for account #${activeWithdrawAccount.accountNumber}`);
      }

      router.refresh();
    } catch (err: unknown) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenPayoutReview = (request: MaturityPayoutRequestItem) => {
    setReviewingPayoutRequest(request);
    setReviewComments("");
    setReviewError(null);
  };

  const handleApprovePayoutRequest = async () => {
    if (!reviewingPayoutRequest) return;
    setIsReviewActionLoading(true);
    setReviewError(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(
        `/api/term-deposits/payout-requests/${reviewingPayoutRequest.id}/approve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reason: reviewComments.trim() || undefined,
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to approve maturity payout request");
      }

      setSuccessMsg(
        `Maturity payout of ₹${Number(reviewingPayoutRequest.payoutAmount).toLocaleString("en-IN")} approved and disbursed for account #${reviewingPayoutRequest.accountNumber}.`
      );
      setReviewingPayoutRequest(null);
      setReviewComments("");
      router.refresh();
    } catch (err: unknown) {
      setReviewError((err as Error).message);
    } finally {
      setIsReviewActionLoading(false);
    }
  };

  const handleRejectPayoutRequest = async () => {
    if (!reviewingPayoutRequest) return;
    if (reviewComments.trim().length < 3) {
      setReviewError("Please provide a rejection reason (at least 3 characters).");
      return;
    }

    setIsReviewActionLoading(true);
    setReviewError(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(
        `/api/term-deposits/payout-requests/${reviewingPayoutRequest.id}/reject`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reason: reviewComments.trim(),
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || "Failed to reject maturity payout request");
      }

      setSuccessMsg(
        `Maturity payout request for account #${reviewingPayoutRequest.accountNumber} was rejected.`
      );
      setReviewingPayoutRequest(null);
      setReviewComments("");
      router.refresh();
    } catch (err: unknown) {
      setReviewError((err as Error).message);
    } finally {
      setIsReviewActionLoading(false);
    }
  };

  // ----------------------------------------------------
  // CUMULATIVE RD TOTAL COMPUTATION
  // ----------------------------------------------------
  const rdRows = useMemo(() => {
    if (!activeRdAccount?.rdInstallments?.length) return [];
    let runningTotal = 0;

    return activeRdAccount.rdInstallments.map((inst, index) => {
      const isPaid = inst.status === "PAID";
      const instAmount = isPaid
        ? parseFloat(inst.amountPaid)
        : parseFloat(customAmounts[inst.installmentNumber] || inst.amountDue || "1000");

      if (isPaid) {
        runningTotal += instAmount;
      }

      const dueDateObj = new Date(inst.dueDate);
      const monthName = dueDateObj.toLocaleString("en-US", { month: "long", year: "numeric" });
      const defaultDateStr = dueDateObj.toISOString().slice(0, 10);

      return {
        ...inst,
        displaySl: inst.installmentNumber || index + 1,
        monthName,
        defaultDateStr,
        enteredDate: customDates[inst.installmentNumber] || getTodayBusinessDate(),
        enteredAmount: customAmounts[inst.installmentNumber] || inst.amountDue,
        runningTotal: isPaid ? runningTotal : runningTotal + instAmount,
        isPaid,
      };
    });
  }, [activeRdAccount, customAmounts, customDates]);

  // Total deposited so far for selected RD
  const totalRdDepositedSoFar = useMemo(() => {
    if (!activeRdAccount?.rdInstallments?.length) {
      return parseFloat(activeRdAccount?.currentBalance || "0");
    }
    return activeRdAccount.rdInstallments
      .filter((i) => i.status === "PAID")
      .reduce((sum, i) => sum + parseFloat(i.amountPaid), 0);
  }, [activeRdAccount]);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header & Metrics Banner */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b pb-4 print:hidden">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Wallet className="h-7 w-7 text-indigo-600" />
            Deposits & Term Investments Desk
          </h1>
          <p className="text-sm text-slate-500">
            Manage Recurring Deposits (RD), Fixed Deposit Certificates (FD), and Withdrawal Settlement.
          </p>
        </div>

        {/* Quick summary stats */}
        <div className="flex items-center gap-3">
          <div className="bg-indigo-50 border border-indigo-100 rounded-xl px-3.5 py-2 text-right">
            <span className="text-xs font-semibold text-indigo-600 uppercase block">Total Deposits</span>
            <span className="text-lg font-bold text-indigo-950">
              ₹{Number(summary.totalTermDepositBalance).toLocaleString("en-IN")}
            </span>
          </div>
          <div className="bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2 text-right">
            <span className="text-xs font-semibold text-emerald-600 uppercase block">Active RD / FD</span>
            <span className="text-base font-bold text-emerald-950">
              {summary.activeRdCount} RD / {summary.activeFdCount} FD
            </span>
          </div>
        </div>
      </div>

      {/* Notifications */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-rose-500 hover:text-rose-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-500 hover:text-emerald-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Exactly 3 simple tabs: RD, FD, withdraw + Scheme Manager */}
      <div className="border-b border-slate-200 print:hidden flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <nav className="flex space-x-2 sm:space-x-4 overflow-x-auto">
          <button
            onClick={() => {
              setActiveTab("RD");
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            className={`flex items-center gap-2 px-5 py-3 border-b-2 font-bold text-sm transition-all ${
              activeTab === "RD"
                ? "border-indigo-600 text-indigo-600 bg-indigo-50/50 rounded-t-lg"
                : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
            }`}
          >
            <Clock className="h-4 w-4" />
            RD (Recurring Deposit)
            <Badge variant="info" className="ml-1 bg-white text-indigo-700 text-xs font-semibold">
              {summary.activeRdCount} Active
            </Badge>
          </button>

          <button
            onClick={() => {
              setActiveTab("FD");
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            className={`flex items-center gap-2 px-5 py-3 border-b-2 font-bold text-sm transition-all ${
              activeTab === "FD"
                ? "border-indigo-600 text-indigo-600 bg-indigo-50/50 rounded-t-lg"
                : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
            }`}
          >
            <Award className="h-4 w-4" />
            FD (Fixed Deposit Certificate)
            <Badge variant="info" className="ml-1 bg-white text-indigo-700 text-xs font-semibold">
              {summary.activeFdCount} Active
            </Badge>
          </button>

          <button
            onClick={() => {
              setActiveTab("withdraw");
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            className={`flex items-center gap-2 px-5 py-3 border-b-2 font-bold text-sm transition-all ${
              activeTab === "withdraw"
                ? "border-indigo-600 text-indigo-600 bg-indigo-50/50 rounded-t-lg"
                : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
            }`}
          >
            <CreditCard className="h-4 w-4" />
            Withdraw (Maturity & Premature Settlement)
            {pendingPayoutCount > 0 && (
              <Badge variant="warning" className="ml-1 text-xs font-semibold">
                {pendingPayoutCount} Pending
              </Badge>
            )}
          </button>
        </nav>

        {activeTab === "RD" && (
          <div className="flex items-center gap-2 pb-2 sm:pb-0 px-2 sm:px-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => openCreateSchemeModal("RD")}
              className="text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <Settings className="h-3.5 w-3.5" />
              RD Schemes
            </Button>
          </div>
        )}
      </div>

      {/* ==================================================== */}
      {/* TAB 1: RD (RECURRING DEPOSIT) */}
      {/* ==================================================== */}
      {activeTab === "RD" && (
        <div className="space-y-6">
          {/* Customer Selection & Filters Card */}
          <Card className="border border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <User className="h-4 w-4 text-indigo-600" />
                    Select Customer for Recurring Deposit (RD)
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Search customer by name, customer code, or mobile number to record installments or issue a new RD.
                  </CardDescription>
                </div>

                {/* Filter pills */}
                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs">
                  <button
                    onClick={() => setRdFilterStatus("ALL")}
                    className={`px-2.5 py-1 rounded-md font-medium transition ${
                      rdFilterStatus === "ALL" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                    }`}
                  >
                    All Customers
                  </button>
                  <button
                    onClick={() => setRdFilterStatus("WITH_RD")}
                    className={`px-2.5 py-1 rounded-md font-medium transition ${
                      rdFilterStatus === "WITH_RD" ? "bg-white text-indigo-700 shadow-xs font-bold" : "text-slate-600"
                    }`}
                  >
                    Has Active RD
                  </button>
                  <button
                    onClick={() => setRdFilterStatus("WITHOUT_RD")}
                    className={`px-2.5 py-1 rounded-md font-medium transition ${
                      rdFilterStatus === "WITHOUT_RD" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                    }`}
                  >
                    No RD
                  </button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={rdCustomerSearch}
                    onChange={(e) => setRdCustomerSearch(e.target.value)}
                    placeholder="Search customer by name, code or mobile..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Quick selector dropdown */}
                <select
                  value={selectedRdCustomer?.id || ""}
                  onChange={(e) => {
                    const cust = customers.find((c) => c.id === e.target.value) || null;
                    setSelectedRdCustomer(cust);
                    setSelectedRdAccountId(null);
                    setShowIssueNewRdForm(false);
                  }}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-xs"
                >
                  <option value="">-- Choose from {filteredRdCustomers.length} customers --</option>
                  {filteredRdCustomers.slice(0, 50).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.customerCode} - {c.phone})
                    </option>
                  ))}
                </select>
              </div>

              {/* Selected Customer Banner */}
              {selectedRdCustomer ? (
                <div className="p-3 bg-indigo-50/80 border border-indigo-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-sm">
                      {selectedRdCustomer.fullName.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-indigo-950 flex items-center gap-2">
                        {selectedRdCustomer.fullName}
                        <Badge variant="neutral" className="bg-white text-indigo-700 text-xs">
                          {selectedRdCustomer.customerCode}
                        </Badge>
                      </h3>
                      <p className="text-xs text-indigo-700">Phone: {selectedRdCustomer.phone}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {customerRdAccounts.length > 0 && (
                      <span className="text-xs text-indigo-800 font-semibold">
                        {customerRdAccounts.length} RD Account(s) Found
                      </span>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setShowIssueNewRdForm((prev) => !prev)}
                      className="bg-white hover:bg-indigo-50 text-indigo-700 border-indigo-200 text-xs"
                    >
                      <PlusCircle className="h-3.5 w-3.5 mr-1" />
                      {showIssueNewRdForm ? "Cancel New RD" : "+ Issue New RD"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="p-6 text-center border border-dashed rounded-xl border-slate-200 text-slate-500 text-sm">
                  Please search and select a customer above to manage or issue a Recurring Deposit.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Condition 1: If selected customer has NO active RD, OR user clicked "+ Issue New RD" */}
          {selectedRdCustomer && (customerRdAccounts.length === 0 || showIssueNewRdForm) && (
            <Card className="border border-indigo-200 shadow-sm bg-gradient-to-br from-white to-indigo-50/30">
              <CardHeader className="pb-3 border-b border-indigo-100">
                <CardTitle className="text-base font-bold text-indigo-950 flex items-center gap-2">
                  <PlusCircle className="h-5 w-5 text-indigo-600" />
                  Issue New Recurring Deposit (RD) Account
                </CardTitle>
                <CardDescription className="text-xs text-slate-600">
                  Customer {selectedRdCustomer.fullName} does not have an active RD, or is opening an additional scheme.
                  Set starting date, tenure, and monthly installment amount.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4">
                <form onSubmit={handleIssueNewRd} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Starting Date (Anniversary)
                      </label>
                      <input
                        type="date"
                        value={newRdForm.startDate}
                        onChange={(e) => setNewRdForm({ ...newRdForm, startDate: e.target.value })}
                        className="w-full text-sm border border-slate-300 rounded-lg p-2 bg-white focus:ring-2 focus:ring-indigo-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Time Period (Tenure Months)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="120"
                        value={newRdForm.termMonths}
                        onChange={(e) =>
                          setNewRdForm({ ...newRdForm, termMonths: parseInt(e.target.value, 10) || 12 })
                        }
                        className="w-full text-sm border border-slate-300 rounded-lg p-2 bg-white focus:ring-2 focus:ring-indigo-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Monthly Deposit Amount (₹)
                      </label>
                      <input
                        type="number"
                        step="100"
                        min="100"
                        value={newRdForm.monthlyDeposit}
                        onChange={(e) => setNewRdForm({ ...newRdForm, monthlyDeposit: e.target.value })}
                        className="w-full text-sm border border-slate-300 rounded-lg p-2 bg-white focus:ring-2 focus:ring-indigo-500 font-bold text-indigo-900"
                        placeholder="e.g. 1000"
                        required
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <Button
                      type="submit"
                      disabled={isLoading}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm px-6 py-2 shadow-md"
                    >
                      {isLoading ? "Issuing RD..." : "Confirm & Issue New RD"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Condition 2: If customer has RD account(s), show the Tabular Installment List & Closure Bar */}
          {selectedRdCustomer && activeRdAccount && !showIssueNewRdForm && (
            <div className="space-y-6">
              {/* Active RD Account Banner */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">RD Account:</span>
                    <span className="text-base font-extrabold text-indigo-950 font-mono">
                      {activeRdAccount.accountNumber}
                    </span>
                    <Badge
                      variant={activeRdAccount.status === "ACTIVE" ? "success" : "neutral"}
                      className="text-xs font-semibold"
                    >
                      {activeRdAccount.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    Started: <span className="font-semibold text-slate-800">{activeRdAccount.depositDate}</span> |
                    Maturity: <span className="font-semibold text-slate-800">{activeRdAccount.maturityDate}</span>
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <span className="text-xs text-slate-500 block font-medium">Total Deposited So Far</span>
                    <span className="text-xl font-black text-emerald-700">
                      ₹{totalRdDepositedSoFar.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  {customerRdAccounts.length > 1 && (
                    <select
                      value={activeRdAccount.id}
                      onChange={(e) => setSelectedRdAccountId(e.target.value)}
                      className="text-xs border border-slate-200 rounded-lg p-2 bg-slate-50"
                    >
                      {customerRdAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.accountNumber} ({a.status})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* TABULAR LIST: sl number, date, month, amount deposited, total */}
              <Card className="border border-slate-200 shadow-sm">
                <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Layers className="h-4 w-4 text-indigo-600" />
                      Recurring Deposit Monthly Installment Schedule
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500">
                      Maker can enter deposit amount month-basis in the row. Default same date but can change manually. Checker can approve.
                    </CardDescription>
                  </div>
                  <Badge variant="neutral" className="text-xs bg-slate-50">
                    {rdRows.filter((r) => r.isPaid).length} / {rdRows.length} Months Completed
                  </Badge>
                </CardHeader>

                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead className="w-14 text-center font-bold">SL No.</TableHead>
                        <TableHead className="font-bold">Date</TableHead>
                        <TableHead className="font-bold">Month</TableHead>
                        <TableHead className="font-bold text-right">Amount Deposited</TableHead>
                        <TableHead className="font-bold text-right">Total (Cumulative)</TableHead>
                        <TableHead className="text-center font-bold">Status & Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rdRows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="p-0">
                            <TableEmptyState message="No installment rows found for this RD account" />
                          </TableCell>
                        </TableRow>
                      ) : (
                        rdRows.map((row) => (
                          <TableRow
                            key={row.id}
                            className={row.isPaid ? "bg-emerald-50/20" : "hover:bg-slate-50/50"}
                          >
                            {/* 1. SL Number */}
                            <TableCell className="text-center font-mono font-bold text-slate-600">
                              {row.displaySl}
                            </TableCell>

                            {/* 2. Date: editable input for pending row or shows paid date */}
                            <TableCell>
                              {row.isPaid ? (
                                <span className="font-medium text-slate-700">
                                  {row.paidAt
                                    ? new Date(row.paidAt).toLocaleDateString("en-IN")
                                    : row.defaultDateStr}
                                </span>
                              ) : (
                                <input
                                  type="date"
                                  value={row.enteredDate}
                                  onChange={(e) =>
                                    setCustomDates({
                                      ...customDates,
                                      [row.installmentNumber]: e.target.value,
                                    })
                                  }
                                  className="text-xs px-2 py-1 border border-slate-300 rounded-md focus:ring-1 focus:ring-indigo-500 bg-white"
                                />
                              )}
                            </TableCell>

                            {/* 3. Month: e.g. January 2026 */}
                            <TableCell className="font-semibold text-slate-900">
                              {row.monthName}
                            </TableCell>

                            {/* 4. Amount Deposited: maker can enter month basis below in the row */}
                            <TableCell className="text-right">
                              {row.isPaid ? (
                                <span className="font-bold text-emerald-800">
                                  ₹{Number(row.amountPaid).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                </span>
                              ) : (
                                <div className="inline-flex items-center gap-1 justify-end">
                                  <span className="text-xs text-slate-400">₹</span>
                                  <input
                                    type="number"
                                    step="50"
                                    min="1"
                                    value={row.enteredAmount}
                                    onChange={(e) =>
                                      setCustomAmounts({
                                        ...customAmounts,
                                        [row.installmentNumber]: e.target.value,
                                      })
                                    }
                                    className="w-24 text-right text-xs px-2 py-1 border border-slate-300 rounded-md focus:ring-1 focus:ring-indigo-500 font-bold bg-white"
                                  />
                                </div>
                              )}
                            </TableCell>

                            {/* 5. Total: running cumulative total */}
                            <TableCell className="text-right font-black text-indigo-950">
                              ₹{row.runningTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </TableCell>

                            {/* 6. Status & Action */}
                            <TableCell className="text-center">
                              {row.isPaid ? (
                                <div className="flex items-center justify-center gap-1.5">
                                  <Badge variant="success" className="text-[11px] font-bold">
                                    <Check className="h-3 w-3 mr-1" />
                                    PAID
                                  </Badge>
                                  {row.receiptNumber && (
                                    <span className="text-[10px] text-slate-400 font-mono">
                                      ({row.receiptNumber})
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div className="flex items-center justify-center gap-2">
                                  <Button
                                    size="sm"
                                    disabled={isLoading || activeRdAccount.status !== "ACTIVE"}
                                    onClick={() =>
                                      handleDepositRdInstallment(
                                        row.installmentNumber,
                                        row.enteredAmount,
                                        row.enteredDate
                                      )
                                    }
                                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-3 py-1 h-7"
                                  >
                                    Deposit / Record
                                  </Button>
                                  <Badge variant="neutral" className="text-[10px] bg-slate-50 text-slate-500">
                                    Checker Dual Control
                                  </Badge>
                                </div>
                              )}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              {/* BELOW THE TABLE: INPUT BAR FOR CLOSING RD */}
              <Card className="border-2 border-indigo-200 bg-gradient-to-r from-slate-50 via-indigo-50/20 to-white shadow-md">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-black text-indigo-950 flex items-center gap-2">
                      <CreditCard className="h-5 w-5 text-indigo-600" />
                      Recurring Deposit Settlement & Closure Desk
                    </CardTitle>
                    <Badge variant="info" className="bg-white text-indigo-700 font-bold">
                      Total Deposited: ₹{totalRdDepositedSoFar.toLocaleString("en-IN")}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs text-slate-600">
                    For full maturity (e.g. if total deposit is ₹12,000, maker can enter ₹14,000 to close RD).
                    Choose time to close (e.g. if RD is done Jan–Apr, choose June for maturity) and click Close.
                  </CardDescription>
                </CardHeader>

                <CardContent className="pt-2">
                  {activeRdAccount.status === "MATURED" || activeRdAccount.status === "PREMATURE_CLOSED" ? (
                    <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
                        <div>
                          <p className="font-bold text-sm">
                            RD Account #{activeRdAccount.accountNumber} is already {activeRdAccount.status}
                          </p>
                          <p className="text-xs text-emerald-700">
                            Closed on {activeRdAccount.closureDate || activeRdAccount.maturityDate} with payout of ₹
                            {Number(activeRdAccount.closureAmount || activeRdAccount.projectedMaturityValue).toLocaleString("en-IN")}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 items-end">
                      {/* 1. Enter Closing Amount */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Closing / Maturity Amount (₹)
                        </label>
                        <input
                          type="number"
                          step="100"
                          value={rdClosingAmount}
                          onChange={(e) => setRdClosingAmount(e.target.value)}
                          placeholder={`e.g. ${(totalRdDepositedSoFar * 1.15).toFixed(0)}`}
                          className="w-full text-sm font-bold text-indigo-950 px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      {/* 2. Choose Time / Month to close */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Choose Time / Month to Close
                        </label>
                        <input
                          type="date"
                          value={rdClosingDate}
                          onChange={(e) => setRdClosingDate(e.target.value)}
                          className="w-full text-sm px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      {/* 3. Payout Destination */}
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Disburse Payout Via
                        </label>
                        <div className="flex gap-2">
                          <select
                            value={rdClosingDestination}
                            onChange={(e) =>
                              setRdClosingDestination(e.target.value as "CASH" | "SAVINGS")
                            }
                            className="text-xs px-2 py-2 border border-slate-300 rounded-lg bg-white flex-1"
                          >
                            <option value="CASH">Cash Desk</option>
                            <option value="SAVINGS">Savings Account</option>
                          </select>

                          {rdClosingDestination === "SAVINGS" && (
                            <select
                              value={rdClosingSavingsId}
                              onChange={(e) => setRdClosingSavingsId(e.target.value)}
                              className="text-xs px-2 py-2 border border-slate-300 rounded-lg bg-white flex-1"
                            >
                              <option value="">Select Savings...</option>
                              {savingsAccounts
                                .filter((s) => s.customerId === selectedRdCustomer.id)
                                .map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.accountNumber}
                                  </option>
                                ))}
                            </select>
                          )}
                        </div>
                      </div>

                      {/* 4. Close Button */}
                      <div>
                        <Button
                          disabled={isLoading}
                          onClick={handleCloseRd}
                          className="w-full bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm py-2 shadow-sm"
                        >
                          {isLoading ? "Closing RD..." : "Close RD & Disburse"}
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* ==================================================== */}
      {/* TAB 2: FD (FIXED DEPOSIT CERTIFICATE) */}
      {/* ==================================================== */}
      {activeTab === "FD" && (
        <div className="space-y-6">
          {/* Customer Selection Card */}
          <Card className="border border-slate-200 shadow-sm print:hidden">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <User className="h-4 w-4 text-indigo-600" />
                    Select Customer for Fixed Deposit (FD) Certificate
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Choose customer to generate an authentic Fixed Deposit Certificate or view existing active FDs.
                  </CardDescription>
                </div>

                {/* Filter pills & View Active FDs button */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setFdFilterStatus("ALL");
                        setShowActiveFds(false);
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium transition ${
                        fdFilterStatus === "ALL" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                      }`}
                    >
                      All Customers
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFdFilterStatus("WITH_FD");
                        setShowActiveFds(true);
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium transition ${
                        fdFilterStatus === "WITH_FD"
                          ? "bg-white text-indigo-700 shadow-xs font-bold"
                          : "text-slate-600"
                      }`}
                    >
                      Has Active FD
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFdFilterStatus("WITHOUT_FD");
                        setShowActiveFds(false);
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium transition ${
                        fdFilterStatus === "WITHOUT_FD"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      No Active FD
                    </button>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant={showActiveFds ? "primary" : "outline"}
                    onClick={() => setShowActiveFds((prev) => !prev)}
                    className={
                      showActiveFds
                        ? "bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                        : "bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold"
                    }
                  >
                    <Filter className="h-3.5 w-3.5" />
                    {showActiveFds ? "Hide Active FDs" : "View Active FDs"} ({activeFdAccounts.length})
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={fdCustomerSearch}
                    onChange={(e) => setFdCustomerSearch(e.target.value)}
                    placeholder="Search by customer name, code, mobile, or FDR no..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <select
                  value={selectedFdCustomer?.id || ""}
                  onChange={(e) => {
                    const cust = customers.find((c) => c.id === e.target.value) || null;
                    setSelectedFdCustomer(cust);
                    setSelectedFdAccountId(null);
                    setIsFdApproved(false);
                  }}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-xs"
                >
                  <option value="">-- Choose from {filteredFdCustomers.length} customers --</option>
                  {filteredFdCustomers.slice(0, 50).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.customerCode})
                    </option>
                  ))}
                </select>
              </div>

              {/* Active FDs List / Selection Table */}
              {showActiveFds && (
                <div className="border border-indigo-200 rounded-xl overflow-hidden bg-white">
                  <div className="px-4 py-2.5 bg-indigo-50/70 border-b border-indigo-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Award className="h-4 w-4 text-indigo-600" />
                      <span className="text-xs font-bold text-indigo-950">
                        Active Fixed Deposits ({filteredActiveFdAccounts.length}
                        {fdCustomerSearch.trim() ? ` of ${activeFdAccounts.length}` : ""})
                      </span>
                    </div>
                    <span className="text-[11px] text-indigo-700">
                      Click Select to view or print a certificate
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    <Table>
                      <TableHeader className="bg-slate-50">
                        <TableRow>
                          <TableHead className="font-bold">FDR No.</TableHead>
                          <TableHead className="font-bold">Customer</TableHead>
                          <TableHead className="font-bold text-right">Principal</TableHead>
                          <TableHead className="font-bold text-right">Maturity Value</TableHead>
                          <TableHead className="font-bold">Deposit Date</TableHead>
                          <TableHead className="font-bold">Maturity Date</TableHead>
                          <TableHead className="text-center font-bold">Status</TableHead>
                          <TableHead className="text-right font-bold">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredActiveFdAccounts.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="p-0">
                              <TableEmptyState
                                message={
                                  fdCustomerSearch.trim()
                                    ? "No active Fixed Deposits match your search."
                                    : "No active Fixed Deposits found."
                                }
                              />
                            </TableCell>
                          </TableRow>
                        ) : (
                          filteredActiveFdAccounts.map((fd) => {
                            const isSelected = selectedFdAccountId === fd.id;
                            return (
                              <TableRow
                                key={fd.id}
                                className={isSelected ? "bg-indigo-50/60" : "hover:bg-slate-50/70"}
                              >
                                <TableCell className="font-mono font-semibold text-xs text-slate-900 whitespace-nowrap">
                                  {fd.accountNumber}
                                </TableCell>
                                <TableCell>
                                  <div className="text-xs font-bold text-slate-900">
                                    {fd.customer.fullName}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {fd.customer.customerCode} • {fd.customer.phone}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right text-xs font-bold text-slate-900 whitespace-nowrap">
                                  ₹{Number(fd.principal).toLocaleString("en-IN")}
                                </TableCell>
                                <TableCell className="text-right text-xs font-bold text-emerald-700 whitespace-nowrap">
                                  ₹{Number(fd.projectedMaturityValue).toLocaleString("en-IN")}
                                </TableCell>
                                <TableCell className="text-xs text-slate-700 whitespace-nowrap">
                                  {fd.depositDate}
                                </TableCell>
                                <TableCell className="text-xs text-slate-700 whitespace-nowrap">
                                  {fd.maturityDate}
                                </TableCell>
                                <TableCell className="text-center">
                                  <Badge variant="success" className="text-[10px] font-bold">
                                    {fd.status}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={isSelected ? "secondary" : "primary"}
                                    onClick={() => handleSelectFdAccount(fd)}
                                    className={
                                      isSelected
                                        ? "h-7 text-xs font-semibold"
                                        : "h-7 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
                                    }
                                  >
                                    {isSelected ? "Selected" : "Select"}
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              {/* Customer Selected Pills / Existing FDs */}
              {selectedFdCustomer && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs">
                      {selectedFdCustomer.fullName.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        {selectedFdCustomer.fullName} ({selectedFdCustomer.customerCode})
                      </p>
                      <p className="text-[11px] text-slate-500">Phone: {selectedFdCustomer.phone}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {customerFdAccounts.map((fd) => (
                      <button
                        type="button"
                        key={fd.id}
                        onClick={() => handleSelectFdAccount(fd)}
                        className={`text-xs px-2.5 py-1 rounded-lg border font-medium transition ${
                          selectedFdAccountId === fd.id
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                        }`}
                      >
                        {fd.accountNumber} (₹{Number(fd.principal).toLocaleString("en-IN")})
                        {fd.status !== "ACTIVE" ? ` • ${fd.status}` : ""}
                      </button>
                    ))}

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedFdAccountId(null);
                        setFdCertForm(getDefaultFdForm());
                        setIsFdApproved(false);
                      }}
                      className="text-xs bg-white text-indigo-700 border-indigo-300"
                    >
                      + New FD Certificate
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* FD CERTIFICATE FORMAT (ON SCREEN & PRINTABLE) */}
          {selectedFdCustomer ? (
            <div className="space-y-4">
              {/* Action Toolbar above Certificate */}
              <div className="flex items-center justify-between print:hidden">
                <div className="flex items-center gap-2">
                  <Badge variant={isFdApproved ? "success" : "neutral"} className="text-xs font-bold">
                    {isFdApproved ? "✓ Certificate Approved" : "Maker Draft Mode"}
                  </Badge>
                  {activeFdAccount && (
                    <span className="text-xs text-slate-500 font-mono">
                      Ref #{activeFdAccount.accountNumber}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {!selectedFdAccountId && (
                    <Button
                      size="sm"
                      onClick={handleIssueFdCertificate}
                      disabled={isLoading}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs"
                    >
                      {isLoading ? "Saving..." : "Save & Register Certificate"}
                    </Button>
                  )}

                  {!isFdApproved && selectedFdAccountId && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setIsFdApproved(true);
                        setSuccessMsg("Certificate approved by authorized checker!");
                      }}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 mr-1" />
                      Approve Certificate
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void printElementById(
                        "printable-fd-certificate",
                        `FD-Certificate-${activeFdAccount?.accountNumber || selectedFdCustomer.customerCode}`
                      )
                    }
                    className="border-slate-300 hover:bg-slate-100 font-bold text-xs flex items-center gap-1.5"
                  >
                    <Printer className="h-4 w-4 text-slate-600" />
                    Download / Print Certificate
                  </Button>
                </div>
              </div>

              {/* The Official Certificate Box */}
              <div
                id="printable-fd-certificate"
                className="bg-gradient-to-br from-amber-50/20 via-white to-slate-50/40 p-8 sm:p-12 rounded-2xl border-4 border-double border-amber-800/40 shadow-xl text-slate-900 relative"
              >
                {/* Decorative Inner Border */}
                <div className="border border-amber-700/30 p-6 sm:p-8 rounded-xl space-y-6">
                  {/* Certificate Top Header */}
                  <div className="text-center space-y-1.5 pb-4 border-b-2 border-amber-700/20">
                    {companyInfo.companyLogo ? (
                      <img
                        src={companyInfo.companyLogo}
                        alt={companyInfo.companyName}
                        className="h-14 w-auto mx-auto object-contain mb-1"
                      />
                    ) : (
                      <div className="inline-flex items-center justify-center p-2 rounded-full bg-amber-100 text-amber-900 mb-1">
                        <Award className="h-8 w-8" />
                      </div>
                    )}
                    <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-slate-900">
                      {companyInfo.companyName}
                    </h2>
                    {(companyInfo.companyAddress || companyInfo.phoneNumber || companyInfo.companyRegistrationDetails) && (
                      <p className="text-[11px] text-slate-600 max-w-xl mx-auto leading-snug">
                        {[
                          companyInfo.companyAddress,
                          companyInfo.phoneNumber ? `Tel: ${companyInfo.phoneNumber}` : "",
                          companyInfo.companyRegistrationDetails,
                        ]
                          .filter(Boolean)
                          .join(" • ")}
                      </p>
                    )}
                    <div className="pt-2">
                      <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-wider text-slate-900 font-serif">
                        Fixed Deposit Certificate
                      </h3>
                      <p className="text-xs uppercase font-extrabold tracking-widest text-amber-800">
                        Term Deposit Receipt & Guarantee Certificate
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-between items-center text-xs text-slate-500 pt-2 font-mono gap-2">
                      <span>
                        FDR NO:{" "}
                        <strong>
                          {activeFdAccount?.accountNumber || "NEW (Auto-assigned)"}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        DATE:{" "}
                        {selectedFdAccountId ? (
                          <strong>{fdCertForm.depositDate}</strong>
                        ) : (
                          <>
                            <input
                              type="date"
                              value={fdCertForm.depositDate}
                              onChange={(e) => handleFdDepositDateChange(e.target.value)}
                              className="px-1.5 py-0.5 text-xs font-bold border border-amber-300 rounded bg-white text-slate-800 print:hidden"
                            />
                            <strong className="hidden print:inline">{fdCertForm.depositDate}</strong>
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Depositor Statement */}
                  <p className="text-sm text-slate-700 leading-relaxed font-serif">
                    This is to certify that{" "}
                    <strong className="text-slate-950 font-sans uppercase underline decoration-amber-500">
                      {selectedFdCustomer.fullName}
                    </strong>{" "}
                    (Customer Code: <strong>{selectedFdCustomer.customerCode}</strong>, Phone:{" "}
                    <strong>{selectedFdCustomer.phone}</strong>) has deposited with{" "}
                    <strong>{companyInfo.companyName}</strong> the sum and terms specified below:
                  </p>

                  {/* Certificate Form Inputs (Editable when creating, display read-only when viewing) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-amber-50/30 rounded-xl border border-amber-200/60 font-sans">
                    {/* 1. Capital Amount */}
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-900 mb-1">
                        Capital Amount (₹)
                      </label>
                      {selectedFdAccountId ? (
                        <p className="text-lg font-black text-slate-900">
                          ₹{Number(fdCertForm.principalAmount).toLocaleString("en-IN")}
                        </p>
                      ) : (
                        <input
                          type="number"
                          step="any"
                          min="1"
                          value={fdCertForm.principalAmount}
                          onChange={(e) =>
                            setFdCertForm({ ...fdCertForm, principalAmount: e.target.value })
                          }
                          className="w-full text-base font-black text-slate-900 px-2.5 py-1.5 border border-amber-300 rounded-lg bg-white"
                          required
                        />
                      )}
                      <p className="text-[10px] text-amber-800 font-serif italic mt-0.5">
                        {numberToWords(parseFloat(fdCertForm.principalAmount))}
                      </p>
                    </div>

                    {/* 2. Time Period */}
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-900 mb-1">
                        Time Period (Months)
                      </label>
                      {selectedFdAccountId ? (
                        <p className="text-base font-bold text-slate-800">
                          {fdCertForm.termMonths} Months
                        </p>
                      ) : (
                        <input
                          type="number"
                          min="1"
                          max="240"
                          value={fdCertForm.termMonths}
                          onChange={(e) => handleFdTermChange(e.target.value)}
                          className="w-full text-sm font-bold text-slate-800 px-2.5 py-1.5 border border-amber-300 rounded-lg bg-white"
                          required
                        />
                      )}
                    </div>

                    {/* 3. Maturity Amount */}
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-emerald-900 mb-1">
                        Maturity Amount (₹)
                      </label>
                      {selectedFdAccountId ? (
                        <p className="text-lg font-black text-emerald-800">
                          ₹{Number(fdCertForm.maturityAmount).toLocaleString("en-IN")}
                        </p>
                      ) : (
                        <input
                          type="number"
                          step="any"
                          min="1"
                          value={fdCertForm.maturityAmount}
                          onChange={(e) =>
                            setFdCertForm({ ...fdCertForm, maturityAmount: e.target.value })
                          }
                          className="w-full text-base font-black text-emerald-800 px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white"
                          required
                        />
                      )}
                      <div className="text-[10px] text-emerald-700 font-serif italic mt-1 flex items-center gap-1.5 flex-wrap">
                        <span>Matures on</span>
                        {selectedFdAccountId ? (
                          <span>{fdCertForm.maturityDate}</span>
                        ) : (
                          <>
                            <input
                              type="date"
                              value={fdCertForm.maturityDate}
                              onChange={(e) =>
                                setFdCertForm({ ...fdCertForm, maturityDate: e.target.value })
                              }
                              className="px-1.5 py-0.5 text-[10px] font-sans not-italic border border-emerald-300 rounded bg-white text-emerald-900 print:hidden"
                            />
                            <span className="hidden print:inline">{fdCertForm.maturityDate}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Nominee Details Section */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-slate-50/80 rounded-xl border border-slate-200 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Nominee Name
                      </label>
                      {selectedFdAccountId ? (
                        <p className="text-sm font-bold text-slate-900">
                          {fdCertForm.nomineeName || "Not Nominated"}
                        </p>
                      ) : (
                        <input
                          type="text"
                          value={fdCertForm.nomineeName}
                          onChange={(e) =>
                            setFdCertForm({ ...fdCertForm, nomineeName: e.target.value })
                          }
                          placeholder="Full name of nominee"
                          className="w-full text-sm px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Nominee Relationship
                      </label>
                      {selectedFdAccountId ? (
                        <p className="text-sm font-bold text-slate-900">
                          {fdCertForm.nomineeRelation || "-"}
                        </p>
                      ) : (
                        <select
                          value={fdCertForm.nomineeRelation}
                          onChange={(e) =>
                            setFdCertForm({ ...fdCertForm, nomineeRelation: e.target.value })
                          }
                          className="w-full text-sm px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="Spouse">Spouse</option>
                          <option value="Son">Son</option>
                          <option value="Daughter">Daughter</option>
                          <option value="Father">Father</option>
                          <option value="Mother">Mother</option>
                          <option value="Brother">Brother</option>
                          <option value="Sister">Sister</option>
                          <option value="Other">Other</option>
                        </select>
                      )}
                    </div>
                  </div>

                  {/* Signatures & Seal Block */}
                  <div className="pt-8 flex justify-between items-end border-t border-dashed border-amber-700/30 text-xs">
                    <div className="text-center space-y-1">
                      <div className="w-36 border-b border-slate-800 pb-1 font-mono font-semibold text-slate-700">
                        {currentUserRole || "Maker Desk"}
                      </div>
                      <p className="font-bold text-[11px] text-slate-500 uppercase">Prepared By (Maker)</p>
                    </div>

                    {/* Official Seal Badge */}
                    <div className="text-center px-4">
                      <div className="h-16 w-16 mx-auto rounded-full border-2 border-dashed border-amber-700/60 flex items-center justify-center text-[10px] uppercase font-bold text-amber-800 leading-tight">
                        Official Seal
                      </div>
                    </div>

                    <div className="text-center space-y-1">
                      <div className="w-40 border-b border-slate-800 pb-1 font-mono font-semibold text-emerald-800">
                        {isFdApproved ? "✓ Authorized Checker" : "Pending Sign-Off"}
                      </div>
                      <p className="font-bold text-[11px] text-slate-500 uppercase">Authorized Signatory</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center border border-dashed rounded-xl border-slate-200 text-slate-500 text-sm">
              Please select a customer above to view or issue an authentic Fixed Deposit Certificate.
            </div>
          )}
        </div>
      )}

      {/* ==================================================== */}
      {/* TAB 3: WITHDRAW (MATURITY & PREMATURE CLOSURE DESK) */}
      {/* ==================================================== */}
      {activeTab === "withdraw" && (
        <div className="space-y-6">
          {/* Customer Selection for Withdrawal */}
          <Card className="border border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-indigo-600" />
                Withdrawal & Settlement Desk (RD & FD)
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Settle maturity payout or premature withdrawal for customer Fixed Deposit and Recurring Deposit accounts.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={withdrawSearch}
                    onChange={(e) => setWithdrawSearch(e.target.value)}
                    placeholder="Search customer with active deposit accounts..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <select
                  value={selectedWithdrawCustomer?.id || ""}
                  onChange={(e) => {
                    const cust = customers.find((c) => c.id === e.target.value) || null;
                    setSelectedWithdrawCustomer(cust);
                    setSelectedWithdrawAccountId(null);
                  }}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-xs"
                >
                  <option value="">-- Choose from {filteredWithdrawCustomers.length} depositors --</option>
                  {filteredWithdrawCustomers.slice(0, 50).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.customerCode})
                    </option>
                  ))}
                </select>
              </div>

              {/* Show Depositor's Accounts to choose */}
              {selectedWithdrawCustomer && (
                <div className="space-y-3 pt-2">
                  <label className="text-xs font-bold text-slate-700 block">
                    Active Term Deposit Accounts for {selectedWithdrawCustomer.fullName}:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {customerWithdrawAccounts.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">No active deposit accounts found.</p>
                    ) : (
                      customerWithdrawAccounts.map((acc) => (
                        <div
                          key={acc.id}
                          onClick={() => {
                            setSelectedWithdrawAccountId(acc.id);
                            setWithdrawPayoutAmount(acc.projectedMaturityValue);
                          }}
                          className={`p-3.5 rounded-xl border cursor-pointer transition ${
                            selectedWithdrawAccountId === acc.id
                              ? "bg-indigo-50/70 border-indigo-500 shadow-xs ring-1 ring-indigo-500"
                              : "bg-white border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          <div className="flex justify-between items-center mb-1">
                            <span className="font-mono font-bold text-xs text-slate-900">
                              {acc.accountNumber}
                            </span>
                            <Badge
                              variant={acc.product.productType === "FD" ? "info" : "neutral"}
                              className="text-[10px] font-bold"
                            >
                              {acc.product.productType}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-600 font-medium">
                            {acc.product.productType === "FD"
                              ? "Fixed Deposit Certificate"
                              : `Scheme: ${acc.product.name}`}
                          </p>
                          <div className="flex justify-between items-center pt-2 text-xs">
                            <span className="text-slate-500">Balance:</span>
                            <span className="font-bold text-emerald-700">
                              ₹{Number(acc.currentBalance).toLocaleString("en-IN")}
                            </span>
                          </div>
                          {pendingPayoutRequestByAccountId.has(acc.id) && (
                            <div className="mt-2 pt-2 border-t border-amber-200/80">
                              <Badge variant="warning" className="text-[10px] font-bold">
                                Pending Checker Approval
                              </Badge>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Withdrawal Settlement Execution Card */}
          {selectedWithdrawCustomer && activeWithdrawAccount && (
            <Card className="border border-slate-200 shadow-sm">
              <CardHeader className="pb-3 border-b border-slate-100">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-emerald-600" />
                      Execute Withdrawal / Settlement: {activeWithdrawAccount.accountNumber}
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500">
                      Disburse full maturity settlement or process premature closure with penal interest adjustment.
                    </CardDescription>
                  </div>

                  {/* Mode Toggle */}
                  <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs">
                    <button
                      onClick={() => {
                        setWithdrawMode("MATURITY");
                        setWithdrawPayoutAmount(activeWithdrawAccount.projectedMaturityValue);
                      }}
                      className={`px-3 py-1.5 rounded-md font-bold transition ${
                        withdrawMode === "MATURITY"
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      Full Maturity Payout
                    </button>
                    <button
                      onClick={() => {
                        setWithdrawMode("PREMATURE");
                        setWithdrawPayoutAmount(activeWithdrawAccount.currentBalance);
                      }}
                      className={`px-3 py-1.5 rounded-md font-bold transition ${
                        withdrawMode === "PREMATURE"
                          ? "bg-rose-600 text-white shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      Premature Withdrawal
                    </button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-4">
                <form onSubmit={handleExecuteWithdrawal} className="space-y-4">
                  {/* Account overview pills */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 rounded-xl text-xs">
                    <div>
                      <span className="text-slate-500 block">Product Type</span>
                      <strong className="text-slate-800">{activeWithdrawAccount.product.productType}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Principal Deposited</span>
                      <strong className="text-slate-800">
                        ₹{Number(activeWithdrawAccount.principal).toLocaleString("en-IN")}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Current Balance</span>
                      <strong className="text-emerald-700">
                        ₹{Number(activeWithdrawAccount.currentBalance).toLocaleString("en-IN")}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Maturity Date</span>
                      <strong className="text-slate-800">{activeWithdrawAccount.maturityDate}</strong>
                    </div>
                  </div>

                  {/* Form fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {withdrawMode === "MATURITY" ? "Maturity Payout Amount (₹)" : "Premature Closure Amount (₹)"}
                      </label>
                      <input
                        type="number"
                        step="100"
                        value={withdrawPayoutAmount}
                        onChange={(e) => setWithdrawPayoutAmount(e.target.value)}
                        className="w-full text-base font-extrabold text-slate-900 px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Disbursement Date
                      </label>
                      <input
                        type="date"
                        value={withdrawDate}
                        onChange={(e) => setWithdrawDate(e.target.value)}
                        className="w-full text-sm px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Disburse To
                      </label>
                      <div className="flex gap-2">
                        <select
                          value={withdrawDestination}
                          onChange={(e) => setWithdrawDestination(e.target.value as "CASH" | "SAVINGS")}
                          className="text-xs px-2 py-2 border border-slate-300 rounded-lg bg-white flex-1"
                        >
                          <option value="CASH">Cash Desk</option>
                          <option value="SAVINGS">Savings Account</option>
                        </select>

                        {withdrawDestination === "SAVINGS" && (
                          <select
                            value={withdrawSavingsId}
                            onChange={(e) => setWithdrawSavingsId(e.target.value)}
                            className="text-xs px-2 py-2 border border-slate-300 rounded-lg bg-white flex-1"
                          >
                            <option value="">Choose Savings...</option>
                            {savingsAccounts
                              .filter((s) => s.customerId === selectedWithdrawCustomer.id)
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.accountNumber}
                                </option>
                              ))}
                          </select>
                        )}
                      </div>
                    </div>
                  </div>

                  {withdrawMode === "PREMATURE" && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Premature Closure Reason
                      </label>
                      <input
                        type="text"
                        value={prematureReason}
                        onChange={(e) => setPrematureReason(e.target.value)}
                        placeholder="State reason for premature withdrawal"
                        className="w-full text-sm px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                        required
                      />
                    </div>
                  )}

                  {withdrawMode === "MATURITY" &&
                    pendingPayoutRequestByAccountId.has(activeWithdrawAccount.id) && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                        <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>
                          A maturity payout request for{" "}
                          <strong>{activeWithdrawAccount.accountNumber}</strong> is already pending
                          checker approval. Review it in the requests table below.
                        </span>
                      </div>
                    )}

                  <div className="pt-2 space-y-2">
                    <Button
                      type="submit"
                      disabled={
                        isLoading ||
                        (withdrawMode === "MATURITY" &&
                          (!canRequestMaturityPayout ||
                            pendingPayoutRequestByAccountId.has(activeWithdrawAccount.id)))
                      }
                      className={`w-full py-2.5 font-extrabold text-sm text-white shadow-md ${
                        withdrawMode === "MATURITY"
                          ? "bg-emerald-600 hover:bg-emerald-700"
                          : "bg-rose-600 hover:bg-rose-700"
                      }`}
                    >
                      {isLoading
                        ? withdrawMode === "MATURITY"
                          ? "Submitting Request..."
                          : "Processing Disbursement..."
                        : withdrawMode === "MATURITY"
                        ? "Disburse Full Maturity Payout"
                        : "Execute Premature Withdrawal"}
                    </Button>
                    {withdrawMode === "MATURITY" && (
                      <p className="text-[11px] text-slate-500 text-center">
                        Clicking &ldquo;Disburse Full Maturity Payout&rdquo; submits this request for
                        checker review. Funds are disbursed only after a checker clicks Review and
                        Approve below.
                      </p>
                    )}
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Checker Review Table: All Maturity Payout Requests */}
          <Card className="border border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-indigo-600" />
                    Maturity Payout Requests (Checker Review)
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Every maker request for Full Maturity Payout appears here. Click Review to
                    inspect details and approve disbursement.
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs">
                  {(
                    [
                      { key: "ALL", label: `All (${payoutRequests.length})` },
                      { key: "PENDING_APPROVAL", label: `Pending (${pendingPayoutCount})` },
                      { key: "APPROVED", label: "Approved" },
                      { key: "REJECTED", label: "Rejected" },
                    ] as const
                  ).map((item) => (
                    <button
                      type="button"
                      key={item.key}
                      onClick={() => setPayoutRequestFilter(item.key)}
                      className={`px-2.5 py-1 rounded-md font-medium transition ${
                        payoutRequestFilter === item.key
                          ? "bg-white text-indigo-700 shadow-xs font-bold"
                          : "text-slate-600"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="font-bold">Account No.</TableHead>
                    <TableHead className="font-bold">Customer</TableHead>
                    <TableHead className="font-bold text-right">Payout Amount</TableHead>
                    <TableHead className="font-bold">Payout Date</TableHead>
                    <TableHead className="font-bold">Destination</TableHead>
                    <TableHead className="font-bold">Requested By</TableHead>
                    <TableHead className="text-center font-bold">Status</TableHead>
                    <TableHead className="text-right font-bold">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPayoutRequests.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="p-0">
                        <TableEmptyState message="No maturity payout requests found." />
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPayoutRequests.map((req) => {
                      const isPending = req.status === "PENDING_APPROVAL";
                      return (
                        <TableRow
                          key={req.id}
                          className={isPending ? "bg-amber-50/30 hover:bg-amber-50/50" : "hover:bg-slate-50/70"}
                        >
                          <TableCell className="whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-xs text-slate-900">
                                {req.accountNumber}
                              </span>
                              <Badge
                                variant={isFdProduct(req.productType) ? "info" : "neutral"}
                                className="text-[10px] font-bold"
                              >
                                {req.productType}
                              </Badge>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="text-xs font-bold text-slate-900">
                              {req.customerName}
                            </div>
                            <div className="text-[11px] text-slate-500">{req.customerCode}</div>
                          </TableCell>
                          <TableCell className="text-right text-xs font-bold text-emerald-700 whitespace-nowrap">
                            ₹{Number(req.payoutAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </TableCell>
                          <TableCell className="text-xs text-slate-700 whitespace-nowrap">
                            {req.payoutDate}
                          </TableCell>
                          <TableCell className="text-xs text-slate-700 whitespace-nowrap">
                            {req.destination === "SAVINGS"
                              ? `Savings (${req.savingsAccountNumber || "Linked"})`
                              : req.cashAccountLabel || "Cash Desk"}
                          </TableCell>
                          <TableCell>
                            <div className="text-xs font-medium text-slate-800">{req.makerName}</div>
                            <div className="text-[11px] text-slate-500">
                              {new Date(req.requestedAt).toLocaleString("en-IN", {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge
                              variant={
                                req.status === "APPROVED"
                                  ? "success"
                                  : req.status === "REJECTED"
                                  ? "danger"
                                  : "warning"
                              }
                              className="text-[10px] font-bold whitespace-nowrap"
                            >
                              {req.status === "PENDING_APPROVAL" ? "PENDING" : req.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <Button
                              type="button"
                              size="sm"
                              variant={isPending ? "primary" : "outline"}
                              onClick={() => handleOpenPayoutReview(req)}
                              className={
                                isPending
                                  ? "h-7 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
                                  : "h-7 text-xs font-semibold"
                              }
                            >
                              {isPending && canApproveMaturityPayout ? "Review" : "View"}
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
        </div>
      )}

      {/* ==================================================== */}
      {/* MATURITY PAYOUT REVIEW & APPROVAL MODAL */}
      {/* ==================================================== */}
      {reviewingPayoutRequest && (() => {
        const isPending = reviewingPayoutRequest.status === "PENDING_APPROVAL";
        const isSelfSubmitted =
          !!reviewingPayoutRequest.makerId &&
          reviewingPayoutRequest.makerId === currentUserId &&
          !isAdmin;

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
                      Review Maturity Payout Request
                    </h3>
                    <p className="text-xs text-slate-500 font-mono">
                      {reviewingPayoutRequest.accountNumber} • {reviewingPayoutRequest.productType}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReviewingPayoutRequest(null);
                    setReviewError(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                {reviewError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                    <span>{reviewError}</span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Request Status
                  </span>
                  <Badge
                    variant={
                      reviewingPayoutRequest.status === "APPROVED"
                        ? "success"
                        : reviewingPayoutRequest.status === "REJECTED"
                        ? "danger"
                        : "warning"
                    }
                    className="text-xs font-bold"
                  >
                    {reviewingPayoutRequest.status === "PENDING_APPROVAL"
                      ? "PENDING APPROVAL"
                      : reviewingPayoutRequest.status}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                  <div>
                    <span className="text-slate-500 block">Customer</span>
                    <strong className="text-slate-900">{reviewingPayoutRequest.customerName}</strong>
                    <span className="text-slate-500 block">{reviewingPayoutRequest.customerCode}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Account Number</span>
                    <strong className="text-slate-900 font-mono">
                      {reviewingPayoutRequest.accountNumber}
                    </strong>
                    <span className="text-slate-500 block">{reviewingPayoutRequest.productType}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Principal Deposited</span>
                    <strong className="text-slate-900">
                      ₹{Number(reviewingPayoutRequest.principal).toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                      })}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Current Balance</span>
                    <strong className="text-slate-900">
                      ₹{Number(reviewingPayoutRequest.currentBalance).toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                      })}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Maturity Date</span>
                    <strong className="text-slate-900">{reviewingPayoutRequest.maturityDate}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Requested Disbursement Date</span>
                    <strong className="text-slate-900">{reviewingPayoutRequest.payoutDate}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Requested Payout Amount</span>
                    <strong className="text-base font-black text-emerald-700">
                      ₹{Number(reviewingPayoutRequest.payoutAmount).toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                      })}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Disburse To</span>
                    <strong className="text-slate-900">
                      {reviewingPayoutRequest.destination === "SAVINGS"
                        ? `Savings (${reviewingPayoutRequest.savingsAccountNumber || "Linked"})`
                        : reviewingPayoutRequest.cashAccountLabel || "Cash Desk"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Requested By (Maker)</span>
                    <strong className="text-slate-900">{reviewingPayoutRequest.makerName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Submitted At</span>
                    <strong className="text-slate-900">
                      {new Date(reviewingPayoutRequest.requestedAt).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </strong>
                  </div>
                </div>

                {!isPending && (
                  <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Reviewed By (Checker):</span>
                      <strong className="text-slate-900">
                        {reviewingPayoutRequest.checkerName || "-"}
                      </strong>
                    </div>
                    {reviewingPayoutRequest.reviewedAt && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Reviewed At:</span>
                        <strong className="text-slate-900">
                          {new Date(reviewingPayoutRequest.reviewedAt).toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </strong>
                      </div>
                    )}
                    {reviewingPayoutRequest.reviewComments && (
                      <div className="pt-1 border-t border-slate-100">
                        <span className="text-slate-500 block mb-0.5">Comments / Reason:</span>
                        <p className="text-slate-800">{reviewingPayoutRequest.reviewComments}</p>
                      </div>
                    )}
                  </div>
                )}

                {isPending && isSelfSubmitted && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      Maker-checker separation: you cannot approve or reject a maturity payout
                      request that you submitted.
                    </span>
                  </div>
                )}

                {isPending && canApproveMaturityPayout && !isSelfSubmitted && (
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

                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <Button
                        type="button"
                        disabled={isReviewActionLoading}
                        onClick={handleApprovePayoutRequest}
                        className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {isReviewActionLoading
                          ? "Processing..."
                          : "Approve & Disburse Full Maturity Payout"}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        disabled={isReviewActionLoading}
                        onClick={handleRejectPayoutRequest}
                        className="text-xs font-bold"
                      >
                        Reject Request
                      </Button>
                    </div>
                  </div>
                )}

                {isPending && !canApproveMaturityPayout && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-xs">
                    Waiting for an authorized checker to review and approve this disbursement.
                  </div>
                )}

                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReviewingPayoutRequest(null);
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

      {/* ==================================================== */}
      {/* SCHEME MANAGEMENT MODAL */}
      {/* ==================================================== */}
      {isSchemeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-sm z-10">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-50 text-indigo-700 rounded-lg">
                  <Layers className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingScheme ? `Edit RD Scheme: ${editingScheme.name}` : "Configure RD Scheme"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {editingScheme
                      ? "Update interest rates, tenure, or limits for this recurring deposit product."
                      : "Create a new Recurring Deposit (RD) scheme."}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsSchemeModalOpen(false);
                  setEditingScheme(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-6">
              {/* Existing Schemes Quick Switcher */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Existing RD Schemes ({rdProducts.length})
                  </label>
                  {!editingScheme ? (
                    <span className="text-[11px] text-indigo-600 font-semibold">Creating New Scheme</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openCreateSchemeModal("RD")}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      + Add Another Scheme
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-1 border border-slate-200 rounded-xl bg-slate-50/50">
                  {rdProducts.map((p) => {
                    const isSelected = editingScheme?.id === p.id;
                    return (
                      <div
                        key={p.id}
                        onClick={() => openEditSchemeModal(p)}
                        className={`p-2.5 rounded-lg border text-left cursor-pointer transition flex items-center justify-between ${
                          isSelected
                            ? "bg-indigo-50 border-indigo-400 text-indigo-950 shadow-sm"
                            : "bg-white border-slate-200 hover:border-slate-300 text-slate-800"
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant="neutral"
                              className="text-[9px] px-1.5 py-0 font-bold bg-emerald-100 text-emerald-800"
                            >
                              {p.productType}
                            </Badge>
                            <span className="text-xs font-bold truncate">{p.name}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {p.interestRate}% p.a. • {p.termMonths} Months
                          </p>
                        </div>
                        <span className="text-[11px] font-semibold text-indigo-600 shrink-0">
                          {isSelected ? "Editing" : "Edit"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Scheme Form */}
              <form onSubmit={handleSaveScheme} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Scheme Type */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Product Type *
                    </label>
                    <select
                      value="RD"
                      disabled
                      className="w-full text-xs font-medium px-3 py-2 border border-slate-300 rounded-lg bg-slate-100"
                    >
                      <option value="RD">Recurring Deposit (RD)</option>
                    </select>
                  </div>

                  {/* Scheme Code */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Scheme Code *
                    </label>
                    <input
                      type="text"
                      value={schemeForm.code}
                      disabled={!!editingScheme}
                      onChange={(e) =>
                        setSchemeForm({ ...schemeForm, code: e.target.value.toUpperCase() })
                      }
                      required
                      placeholder="e.g. RD-STD-12M"
                      className="w-full text-xs font-mono font-semibold px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                </div>

                {/* Scheme Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Scheme Display Name *
                  </label>
                  <input
                    type="text"
                    value={schemeForm.name}
                    onChange={(e) => setSchemeForm({ ...schemeForm, name: e.target.value })}
                    required
                    placeholder="e.g. 1 Year Standard Recurring Deposit"
                    className="w-full text-xs font-medium px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Interest Rate */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Annual Interest Rate (%) *
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={schemeForm.interestRate}
                        onChange={(e) =>
                          setSchemeForm({ ...schemeForm, interestRate: e.target.value })
                        }
                        required
                        className="w-full text-xs font-bold px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                      <span className="absolute right-3 top-2 text-xs font-bold text-slate-400">%</span>
                    </div>
                  </div>

                  {/* Term Months */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Duration (Months) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="600"
                      value={schemeForm.termMonths}
                      onChange={(e) =>
                        setSchemeForm({
                          ...schemeForm,
                          termMonths: parseInt(e.target.value, 10) || 1,
                        })
                      }
                      required
                      className="w-full text-xs font-bold px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  {/* Premature Penalty */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Premature Penalty (% p.a.)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={schemeForm.prematurePenaltyRate}
                      onChange={(e) =>
                        setSchemeForm({
                          ...schemeForm,
                          prematurePenaltyRate: e.target.value,
                        })
                      }
                      className="w-full text-xs font-medium px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Min Principal */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Minimum Deposit Amount (₹)
                    </label>
                    <input
                      type="number"
                      step="100"
                      min="1"
                      value={schemeForm.minPrincipal}
                      onChange={(e) =>
                        setSchemeForm({ ...schemeForm, minPrincipal: e.target.value })
                      }
                      required
                      className="w-full text-xs font-medium px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  {/* Max Principal */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Maximum Deposit Amount (₹)
                    </label>
                    <input
                      type="number"
                      step="1000"
                      min="1"
                      value={schemeForm.maxPrincipal}
                      onChange={(e) =>
                        setSchemeForm({ ...schemeForm, maxPrincipal: e.target.value })
                      }
                      required
                      className="w-full text-xs font-medium px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                {/* Form Buttons */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setIsSchemeModalOpen(false);
                      setEditingScheme(null);
                    }}
                    className="text-xs"
                  >
                    Cancel
                  </Button>

                  <Button
                    type="submit"
                    disabled={isLoading}
                    className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                  >
                    {isLoading
                      ? "Saving Scheme..."
                      : editingScheme
                      ? "Update Scheme"
                      : "Create RD Scheme"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

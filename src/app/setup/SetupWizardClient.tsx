"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  AlertTriangle,
  RefreshCw,
  User,
  Lock,
  Mail,
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import type { SetupStatus } from "@/modules/setup/setup-service";

interface SetupWizardClientProps {
  initialStatus: SetupStatus;
}

const CURRENCY_OPTIONS = [
  { value: "INR", label: "INR — Indian Rupee (₹)" },
  { value: "USD", label: "USD — US Dollar ($)" },
  { value: "BDT", label: "BDT — Bangladeshi Taka (৳)" },
  { value: "GBP", label: "GBP — British Pound (£)" },
  { value: "EUR", label: "EUR — Euro (€)" },
  { value: "NPR", label: "NPR — Nepalese Rupee" },
  { value: "LKR", label: "LKR — Sri Lankan Rupee" },
];

const TIMEZONE_OPTIONS = [
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST, UTC+05:30)" },
  { value: "Asia/Dhaka", label: "Asia/Dhaka (BST, UTC+06:00)" },
  { value: "Asia/Kathmandu", label: "Asia/Kathmandu (NPT, UTC+05:45)" },
  { value: "Asia/Colombo", label: "Asia/Colombo (IST, UTC+05:30)" },
  { value: "UTC", label: "UTC (UTC+00:00)" },
  { value: "Europe/London", label: "Europe/London (GMT/BST)" },
  { value: "America/New_York", label: "America/New_York (EST/EDT)" },
];

const STEPS = [
  { id: 1, label: "Organization", icon: Building2 },
  { id: 2, label: "Location", icon: MapPin },
  { id: 3, label: "Super Admin", icon: ShieldCheck },
  { id: 4, label: "Review", icon: CheckCircle2 },
] as const;

function slugifyOrgCode(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}

export function SetupWizardClient({ initialStatus }: SetupWizardClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState<SetupStatus>(initialStatus);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  const [step, setStep] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Step 1: Organization
  const [organizationName, setOrganizationName] = useState("");
  const [appName, setAppName] = useState("");
  const [organizationCode, setOrganizationCode] = useState("");
  const [orgCodeTouched, setOrgCodeTouched] = useState(false);
  const [officialEmail, setOfficialEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");

  // Step 2: Location & Regional
  const [branchName, setBranchName] = useState("Head Office Branch");
  const [branchCode, setBranchCode] = useState("MAIN-001");
  const [address, setAddress] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [timezone, setTimezone] = useState("Asia/Kolkata");

  // Step 3: Super Admin Account
  const [adminFullName, setAdminFullName] = useState("");
  const [adminUsername, setAdminUsername] = useState("admin");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminConfirmPassword, setAdminConfirmPassword] = useState("");

  const handleOrgNameChange = (value: string) => {
    setOrganizationName(value);
    if (!orgCodeTouched) {
      setOrganizationCode(slugifyOrgCode(value));
    }
  };

  const handleRetryStatus = async () => {
    setIsCheckingStatus(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/setup/status", { cache: "no-store" });
      const data = await res.json();
      setStatus(data);
      if (data.dbReady && !data.needsSetup) {
        router.replace("/login");
      }
    } catch {
      setErrorMessage("Could not reach the server to verify setup status.");
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const validateCurrentStep = (): boolean => {
    setErrorMessage(null);

    if (step === 1) {
      if (organizationName.trim().length < 2) {
        setErrorMessage("Please enter an organization name (at least 2 characters).");
        return false;
      }
      const code = organizationCode.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{2,30}$/.test(code)) {
        setErrorMessage("Organization code must be 2–30 characters using A–Z, 0–9, hyphens, or underscores.");
        return false;
      }
      if (officialEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(officialEmail.trim())) {
        setErrorMessage("Please enter a valid official email address.");
        return false;
      }
      return true;
    }

    if (step === 2) {
      if (branchName.trim().length < 2) {
        setErrorMessage("Please enter the head office branch name.");
        return false;
      }
      if (!/^[A-Z0-9_-]{2,30}$/.test(branchCode.trim().toUpperCase())) {
        setErrorMessage("Branch code must be 2–30 characters using A–Z, 0–9, hyphens, or underscores.");
        return false;
      }
      if (address.trim().length < 2) {
        setErrorMessage("Please enter the organization location / address.");
        return false;
      }
      return true;
    }

    if (step === 3) {
      if (adminFullName.trim().length < 2) {
        setErrorMessage("Please enter the Super Admin full name.");
        return false;
      }
      if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(adminUsername.trim())) {
        setErrorMessage("Username must be 3–50 characters (letters, numbers, dot, hyphen, underscore).");
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
        setErrorMessage("Please enter a valid Super Admin email address.");
        return false;
      }
      if (adminPassword.length < 8) {
        setErrorMessage("Password must be at least 8 characters long.");
        return false;
      }
      if (adminPassword !== adminConfirmPassword) {
        setErrorMessage("Password and confirmation password do not match.");
        return false;
      }
      return true;
    }

    return true;
  };

  const handleNext = () => {
    if (validateCurrentStep()) {
      setStep((s) => Math.min(4, s + 1));
    }
  };

  const handleBack = () => {
    setErrorMessage(null);
    setStep((s) => Math.max(1, s - 1));
  };

  const handleCompleteSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCurrentStep()) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationName: organizationName.trim(),
          appName: appName.trim() || organizationName.trim(),
          organizationCode: organizationCode.trim().toUpperCase(),
          branchName: branchName.trim(),
          branchCode: branchCode.trim().toUpperCase(),
          address: address.trim(),
          officialEmail: officialEmail.trim(),
          phoneNumber: phoneNumber.trim(),
          currency,
          timezone,
          adminFullName: adminFullName.trim(),
          adminUsername: adminUsername.trim(),
          adminEmail: adminEmail.trim(),
          adminPassword,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data?.error?.message || "Setup failed. Please review your details and try again.");
        setIsSubmitting(false);
        return;
      }

      router.replace("/login?setup=complete");
      router.refresh();
    } catch (err) {
      console.error("Setup submission error:", err);
      setErrorMessage("Network error occurred while completing setup. Please try again.");
      setIsSubmitting(false);
    }
  };

  if (!status.dbReady) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center p-4 bg-slate-50">
        <Card className="w-full max-w-lg shadow-md">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <CardTitle>Database Not Ready</CardTitle>
                <CardDescription>
                  Complete this step on your server before launching the setup wizard.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
              {status.message || "The database schema needs to be initialized before setup can continue."}
            </div>

            {status.errorCode === "DATABASE_NOT_INITIALIZED" && (
              <div className="p-3 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono">
                npx prisma migrate deploy
              </div>
            )}

            {errorMessage && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {errorMessage}
              </div>
            )}

            <Button onClick={handleRetryStatus} isLoading={isCheckingStatus} className="w-full">
              <RefreshCw className="h-4 w-4 mr-1.5" />
              Retry Database Check
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 bg-slate-50">
      <div className="w-full max-w-2xl">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-blue-600 text-white shadow-md mb-3 font-extrabold text-xl">
            ₹
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            First-Time Application Setup
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure your organization, primary location, and Super Admin account. This wizard runs once.
          </p>
        </div>

        {/* Stepper */}
        <ol className="grid grid-cols-4 gap-2 mb-6" aria-label="Setup steps">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isActive = step === s.id;
            const isComplete = step > s.id;
            return (
              <li
                key={s.id}
                className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-medium border transition-colors ${
                  isActive
                    ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                    : isComplete
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-white text-slate-500 border-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{s.label}</span>
              </li>
            );
          })}
        </ol>

        <Card className="shadow-md">
          <CardHeader>
            <CardTitle>
              {step === 1 && "Organization Details"}
              {step === 2 && "Location & Regional Settings"}
              {step === 3 && "Create Super Admin Account"}
              {step === 4 && "Review & Complete Setup"}
            </CardTitle>
            <CardDescription>
              {step === 1 && "Enter the official identity for this deployment."}
              {step === 2 && "Set your head office branch, address, currency, and timezone."}
              {step === 3 && "This account will have full administrative access to manage staff and settings."}
              {step === 4 && "Confirm the details below to initialize the application."}
            </CardDescription>
          </CardHeader>

          <CardContent>
            {errorMessage && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
              >
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleCompleteSetup} className="space-y-4">
              {step === 1 && (
                <>
                  <Input
                    label="Organization Name"
                    placeholder="e.g. Sara Mission Financial Services"
                    value={organizationName}
                    onChange={(e) => handleOrgNameChange(e.target.value)}
                    required
                  />
                  <Input
                    label="Application Display Name (optional)"
                    placeholder="Defaults to Organization Name"
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                  />
                  <Input
                    label="Organization Identifier (internal)"
                    placeholder="e.g. SARA-MISSION"
                    value={organizationCode}
                    onChange={(e) => {
                      setOrgCodeTouched(true);
                      setOrganizationCode(e.target.value.toUpperCase());
                    }}
                    helperText="Used internally for multi-tenant isolation; not required during login."
                    required
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      type="email"
                      label="Official Email (optional)"
                      placeholder="contact@organization.org"
                      value={officialEmail}
                      onChange={(e) => setOfficialEmail(e.target.value)}
                    />
                    <Input
                      label="Phone Number (optional)"
                      placeholder="+91 98765 43210"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                    />
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Head Office Branch Name"
                      placeholder="Head Office Branch"
                      value={branchName}
                      onChange={(e) => setBranchName(e.target.value)}
                      required
                    />
                    <Input
                      label="Branch Code"
                      placeholder="MAIN-001"
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value.toUpperCase())}
                      required
                    />
                  </div>
                  <Textarea
                    label="Organization Location / Address"
                    placeholder="Street, city, state/region, postal code"
                    rows={3}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    required
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Select
                      label="Currency"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                    >
                      {CURRENCY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                    <Select
                      label="Timezone"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                    >
                      {TIMEZONE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <Input
                    label="Super Admin Full Name"
                    placeholder="e.g. Administrator Name"
                    value={adminFullName}
                    onChange={(e) => setAdminFullName(e.target.value)}
                    required
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="relative">
                      <Input
                        label="Username"
                        placeholder="e.g. admin"
                        value={adminUsername}
                        onChange={(e) => setAdminUsername(e.target.value)}
                        required
                      />
                      <User className="absolute right-3 top-8 h-4 w-4 text-slate-400 pointer-events-none" />
                    </div>
                    <div className="relative">
                      <Input
                        type="email"
                        label="Email Address"
                        placeholder="admin@organization.org"
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        required
                      />
                      <Mail className="absolute right-3 top-8 h-4 w-4 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="relative">
                      <Input
                        type="password"
                        label="Password"
                        placeholder="Minimum 8 characters"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        required
                      />
                      <Lock className="absolute right-3 top-8 h-4 w-4 text-slate-400 pointer-events-none" />
                    </div>
                    <div className="relative">
                      <Input
                        type="password"
                        label="Confirm Password"
                        placeholder="Re-enter password"
                        value={adminConfirmPassword}
                        onChange={(e) => setAdminConfirmPassword(e.target.value)}
                        required
                      />
                      <Lock className="absolute right-3 top-8 h-4 w-4 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                </>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 divide-y divide-slate-200 text-sm">
                    <div className="p-3.5 grid grid-cols-3 gap-2">
                      <span className="text-slate-500">Organization</span>
                      <span className="col-span-2 font-medium text-slate-900">
                        {organizationName} ({organizationCode.toUpperCase()})
                      </span>
                    </div>
                    <div className="p-3.5 grid grid-cols-3 gap-2">
                      <span className="text-slate-500">Display Name</span>
                      <span className="col-span-2 font-medium text-slate-900">
                        {appName.trim() || organizationName}
                      </span>
                    </div>
                    <div className="p-3.5 grid grid-cols-3 gap-2">
                      <span className="text-slate-500">Head Office</span>
                      <span className="col-span-2 font-medium text-slate-900">
                        {branchName} ({branchCode.toUpperCase()})
                      </span>
                    </div>
                    <div className="p-3.5 grid grid-cols-3 gap-2">
                      <span className="text-slate-500">Location</span>
                      <span className="col-span-2 text-slate-800">{address}</span>
                    </div>
                    <div className="p-3.5 grid grid-cols-3 gap-2">
                      <span className="text-slate-500">Regional</span>
                      <span className="col-span-2 text-slate-800">
                        {currency} · {timezone}
                      </span>
                    </div>
                    <div className="p-3.5 grid grid-cols-3 gap-2">
                      <span className="text-slate-500">Super Admin</span>
                      <span className="col-span-2 font-medium text-slate-900">
                        {adminFullName} · <span className="font-mono">{adminUsername}</span> ({adminEmail})
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-500">
                    Clicking <strong>Complete Setup</strong> will initialize baseline roles, permissions, chart of
                    accounts, the current fiscal period, and lock this setup wizard permanently.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                {step > 1 ? (
                  <Button type="button" variant="outline" onClick={handleBack} disabled={isSubmitting}>
                    <ArrowLeft className="h-4 w-4 mr-1.5" />
                    Back
                  </Button>
                ) : (
                  <div />
                )}

                {step < 4 ? (
                  <Button type="button" onClick={handleNext}>
                    Continue
                    <ArrowRight className="h-4 w-4 ml-1.5" />
                  </Button>
                ) : (
                  <Button type="submit" isLoading={isSubmitting}>
                    <ShieldCheck className="h-4 w-4 mr-1.5" />
                    Complete Setup
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock, User, CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";

interface LoginClientProps {
  setupComplete?: boolean;
}

export function LoginClient({ setupComplete = false }: LoginClientProps) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [branding, setBranding] = useState<{
    appName: string;
    companyName: string;
    companyLogo: string | null;
  }>({
    appName: "Financial Management System",
    companyName: "Staff Portal",
    companyLogo: null,
  });

  useEffect(() => {
    fetch("/api/settings/public", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings) {
          setBranding({
            appName: data.settings.appName || "Financial Management System",
            companyName: data.settings.companyName || "Staff Portal",
            companyLogo: data.settings.companyLogo || null,
          });
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data?.error?.code === "SETUP_REQUIRED") {
          router.replace("/setup");
          return;
        }
        setErrorMessage(data?.error?.message || "Invalid credentials. Please try again.");
        setIsLoading(false);
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      console.error("Login submission error:", err);
      setErrorMessage("Network error occurred. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 bg-slate-50">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white border border-slate-200 text-white shadow-md mb-3 overflow-hidden p-1">
            {branding.companyLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branding.companyLogo} alt="Logo" className="w-full h-full object-contain" />
            ) : (
              <div className="w-full h-full rounded-xl bg-blue-600 flex items-center justify-center font-extrabold text-xl text-white">
                ₹
              </div>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {branding.appName}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {branding.companyName} · Staff Portal
          </p>
        </div>

        <Card className="shadow-md">
          <CardHeader>
            <CardTitle>Staff Authentication</CardTitle>
            <CardDescription>
              Enter your staff username and password to continue
            </CardDescription>
          </CardHeader>
          <CardContent>
            {setupComplete && !errorMessage && (
              <div
                role="status"
                className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Setup completed! Sign in with your new Super Admin credentials.
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
              >
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="relative">
                <Input
                  label="Username"
                  placeholder="Enter your username"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
                <User className="absolute right-3 top-8 h-4 w-4 text-slate-400 pointer-events-none" />
              </div>

              <div className="relative">
                <Input
                  type="password"
                  label="Password"
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <Lock className="absolute right-3 top-8 h-4 w-4 text-slate-400 pointer-events-none" />
              </div>

              <Button type="submit" isLoading={isLoading} className="w-full mt-2">
                <ShieldCheck className="h-4 w-4 mr-1.5" />
                Sign In Securely
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

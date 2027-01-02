"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import {
  LayoutDashboard,
  Users,
  Building,
  FileText,
  BadgePercent,
  PiggyBank,
  Wallet,
  Receipt,
  BookOpen,
  BarChart3,
  ShieldAlert,
  FastForward,
  Clock,
  FileSpreadsheet,
  History,
  Settings,
  KeyRound,
  CalendarClock,
  ChevronDown,
  Landmark,
  ShieldCheck,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { PublicSettings } from "@/modules/settings/settings-service";

interface SidebarProps {
  isSuperAdmin?: boolean;
  showReports?: boolean;
  branding?: PublicSettings;
}

interface NavLinkItem {
  type: "link";
  href: string;
  label: string;
  icon: LucideIcon;
}

interface NavChildItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface NavGroupItem {
  type: "group";
  id: string;
  label: string;
  icon: LucideIcon;
  children: NavChildItem[];
}

type NavEntry = NavLinkItem | NavGroupItem;

function isHrefActive(pathname: string, href: string): boolean {
  return (
    pathname === href ||
    (href !== "/dashboard" &&
      href !== "/collections" &&
      pathname.startsWith(href + "/"))
  );
}

export function Sidebar({ isSuperAdmin = false, showReports = true, branding }: SidebarProps) {
  const pathname = usePathname();
  const [dynamicBranding, setDynamicBranding] = useState<PublicSettings>(
    branding || {
      appName: "Rayhan Microfinance ERP",
      companyName: "Rayhan Financial Services",
      companyLogo: null,
      currency: "INR",
      dateFormat: "DD/MM/YYYY",
      timeZone: "Asia/Kolkata",
    }
  );

  const [logoLoadError, setLogoLoadError] = useState(false);

  useEffect(() => {
    setLogoLoadError(false);
    if (branding) {
      setDynamicBranding(branding);
      return;
    }
    fetch("/api/settings/public", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings) setDynamicBranding(data.settings);
      })
      .catch(() => {});
  }, [branding]);

  const navItems: NavEntry[] = useMemo(
    () => [
      { type: "link", href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      {
        type: "group",
        id: "customers",
        label: "Customers",
        icon: Users,
        children: [
          { href: "/customers", label: "Customer Portal", icon: Users },
          { href: "/groups", label: "Centers & Groups", icon: Building },
        ],
      },
      { type: "link", href: "/loans", label: "Loans", icon: BadgePercent },
      {
        type: "group",
        id: "collections",
        label: "Collections",
        icon: Receipt,
        children: [
          { href: "/collections", label: "Daily Collections", icon: Receipt },
          { href: "/collections/due", label: "Due Collection", icon: Clock },
          { href: "/collections/advance", label: "Advance Collection", icon: FastForward },
          { href: "/collections/sheet", label: "Collection Sheet", icon: FileSpreadsheet },
          { href: "/collections/history", label: "Collection History", icon: History },
        ],
      },
      {
        type: "group",
        id: "deposits-savings",
        label: "Deposits & Savings",
        icon: Landmark,
        children: [
          { href: "/savings", label: "Savings Accounts", icon: PiggyBank },
          { href: "/deposits", label: "RD & FD Deposits", icon: Wallet },
        ],
      },
      {
        type: "group",
        id: "finance-accounting",
        label: "Accounting",
        icon: BookOpen,
        children: [
          { href: "/other-income", label: "Other Income", icon: TrendingUp },
          { href: "/expenses", label: "Expenses", icon: FileText },
          { href: "/accounting", label: "Accounting & Ledger", icon: BookOpen },
        ],
      },
      ...(showReports
        ? [{ type: "link" as const, href: "/reports", label: "Reports & KPIs", icon: BarChart3 }]
        : []),
      ...(isSuperAdmin
        ? [
            {
              type: "group" as const,
              id: "administration",
              label: "Administration",
              icon: ShieldCheck,
              children: [
                { href: "/backdated-entries", label: "Backdated Entries", icon: CalendarClock },
                { href: "/admin/users", label: "Staff Directory", icon: ShieldAlert },
                { href: "/admin/permissions", label: "Staff Permissions", icon: KeyRound },
                { href: "/settings", label: "System Settings", icon: Settings },
              ],
            },
          ]
        : []),
    ],
    [isSuperAdmin, showReports]
  );

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const item of navItems) {
      if (item.type === "group") {
        initial[item.id] = item.children.some((child) => isHrefActive(pathname, child.href));
      }
    }
    return initial;
  });

  useEffect(() => {
    setOpenGroups((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of navItems) {
        if (
          item.type === "group" &&
          item.children.some((child) => isHrefActive(pathname, child.href)) &&
          !prev[item.id]
        ) {
          next[item.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pathname, navItems]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <aside className="w-64 border-r border-slate-200 bg-white flex flex-col h-screen shrink-0 print:hidden">
      <div className="h-16 flex items-center px-6 border-b border-slate-200">
        <Link href="/dashboard" className="flex items-center gap-2.5 font-bold text-slate-900 tracking-tight min-w-0">
          {dynamicBranding.companyLogo && !logoLoadError ? (
            <img
              src={dynamicBranding.companyLogo}
              alt="Logo"
              onError={() => setLogoLoadError(true)}
              className="w-8 h-8 rounded-lg object-contain bg-white shrink-0 shadow-xs border border-slate-200 p-0.5"
            />
          ) : (
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-600 text-white font-extrabold text-sm shadow-xs shrink-0">
              ₹
            </span>
          )}
          <span className="text-sm font-semibold truncate" title={dynamicBranding.appName}>
            {dynamicBranding.appName}
          </span>
        </Link>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Sidebar navigation">
        {navItems.map((item) => {
          const Icon = item.icon;

          if (item.type === "link") {
            const isActive = isHrefActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={clsx(
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                  isActive
                    ? "bg-blue-50 text-blue-700 font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                )}
              >
                <Icon className={clsx("h-4 w-4 shrink-0", isActive ? "text-blue-700" : "text-slate-400")} />
                <span>{item.label}</span>
              </Link>
            );
          }

          const hasActiveChild = item.children.some((child) => isHrefActive(pathname, child.href));
          const isOpen = !!openGroups[item.id];
          const panelId = `nav-group-${item.id}`;

          return (
            <div key={item.id} className="space-y-0.5">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleGroup(item.id)}
                className={clsx(
                  "w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                  hasActiveChild
                    ? "bg-blue-50/70 text-blue-700 font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                )}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={clsx(
                      "h-4 w-4 shrink-0",
                      hasActiveChild ? "text-blue-700" : "text-slate-400"
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <ChevronDown
                  className={clsx(
                    "h-4 w-4 shrink-0 transition-transform duration-150",
                    hasActiveChild ? "text-blue-600" : "text-slate-400",
                    isOpen && "rotate-180"
                  )}
                />
              </button>

              {isOpen && (
                <div
                  id={panelId}
                  className="ml-5 pl-2.5 border-l border-slate-200 space-y-0.5 py-0.5"
                >
                  {item.children.map((child) => {
                    const ChildIcon = child.icon;
                    const isActive = isHrefActive(pathname, child.href);

                    return (
                      <Link
                        key={child.href}
                        href={child.href}
                        className={clsx(
                          "flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors",
                          isActive
                            ? "bg-blue-50 text-blue-700 font-semibold"
                            : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        )}
                      >
                        <ChildIcon
                          className={clsx(
                            "h-3.5 w-3.5 shrink-0",
                            isActive ? "text-blue-700" : "text-slate-400"
                          )}
                        />
                        <span className="truncate">{child.label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 bg-slate-50 text-xs text-slate-500">
        <p className="font-semibold text-slate-700 truncate" title={dynamicBranding.companyName}>
          {dynamicBranding.companyName}
        </p>
        <p className="mt-0.5 text-[11px]">Strict Double-Entry Standard</p>
      </div>
    </aside>
  );
}

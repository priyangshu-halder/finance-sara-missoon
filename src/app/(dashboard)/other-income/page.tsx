import React from "react";
import { getCurrentUser, hasPermission, requireAnyPermission } from "@/lib/permissions/auth-guard";
import { prisma } from "@/lib/db/prisma";
import {
  ensureOtherIncomeAccounts,
  getOtherIncomeEntries,
  getServiceChargePercent,
  OTHER_INCOME_CHECKER_PERMISSION,
  OTHER_INCOME_MAKER_PERMISSION,
  OTHER_INCOME_READ_PERMISSIONS,
} from "@/modules/other-income/other-income-service";
import { OtherIncomeClient } from "./OtherIncomeClient";

export default async function OtherIncomePage() {
  const user = await getCurrentUser();
  if (!user) return null;

  requireAnyPermission(user, ...OTHER_INCOME_READ_PERMISSIONS);

  await ensureOtherIncomeAccounts(prisma, user.organizationId);

  const [entries, serviceChargePercent] = await Promise.all([
    getOtherIncomeEntries(user, { status: "ALL", limit: 200 }),
    getServiceChargePercent(user),
  ]);

  return (
    <OtherIncomeClient
      entries={JSON.parse(JSON.stringify(entries))}
      initialServiceChargePercent={serviceChargePercent}
      currentUserId={user.userId}
      isSuperAdmin={user.isSuperAdmin}
      isAdmin={user.isSuperAdmin || user.isOrgAdmin}
      canCreate={hasPermission(user, OTHER_INCOME_MAKER_PERMISSION)}
      canApprove={hasPermission(user, OTHER_INCOME_CHECKER_PERMISSION)}
    />
  );
}

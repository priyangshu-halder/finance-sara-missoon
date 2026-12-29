import { prisma } from "@/lib/db/prisma";
import { SYSTEM_PERMISSIONS, REUSABLE_PERMISSION_PROFILES } from "./permission-registry";

export async function seedPermissionsAndProfiles(organizationId?: string) {
  // 1. Upsert all granular system permissions
  for (const perm of SYSTEM_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: {
        description: perm.description,
        module: perm.module,
      },
      create: {
        code: perm.code,
        module: perm.module,
        description: perm.description,
      },
    });
  }

  // Fetch all permissions indexed by code
  const dbPermissions = await prisma.permission.findMany();
  const permMap = new Map(dbPermissions.map((p) => [p.code, p.id]));

  // If organizationId provided, or for all active organizations:
  const orgs = organizationId
    ? await prisma.organization.findMany({ where: { id: organizationId } })
    : await prisma.organization.findMany();

  for (const org of orgs) {
    // 2. Ensure SUPER_ADMIN role exists
    const superAdminRole = await prisma.role.upsert({
      where: {
        organizationId_code: {
          organizationId: org.id,
          code: "SUPER_ADMIN",
        },
      },
      update: {},
      create: {
        organizationId: org.id,
        code: "SUPER_ADMIN",
        name: "Super Administrator",
        description: "Full, unrestricted system control and configuration authorization.",
        isSystem: true,
      },
    });

    // Ensure all permissions are linked to SUPER_ADMIN role
    for (const perm of dbPermissions) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: superAdminRole.id,
            permissionId: perm.id,
          },
        },
        update: {},
        create: {
          roleId: superAdminRole.id,
          permissionId: perm.id,
        },
      });
    }

    // Also ensure ORG_ADMIN has all permissions
    const orgAdminRole = await prisma.role.findFirst({
      where: {
        organizationId: org.id,
        code: "ORG_ADMIN",
      },
    });

    if (orgAdminRole) {
      for (const perm of dbPermissions) {
        await prisma.rolePermission.upsert({
          where: {
            roleId_permissionId: {
              roleId: orgAdminRole.id,
              permissionId: perm.id,
            },
          },
          update: {},
          create: {
            roleId: orgAdminRole.id,
            permissionId: perm.id,
          },
        });
      }
    }

    // Helper to link a list of permission codes to a role (idempotent)
    const linkRolePermissions = async (roleId: string, permissionCodes: string[]) => {
      const uniqueCodes = Array.from(new Set(permissionCodes));
      for (const pCode of uniqueCodes) {
        const permId = permMap.get(pCode);
        if (permId) {
          await prisma.rolePermission.upsert({
            where: {
              roleId_permissionId: {
                roleId,
                permissionId: permId,
              },
            },
            update: {},
            create: {
              roleId,
              permissionId: permId,
            },
          });
        }
      }
    };

    // Base neutral/view permissions so makers and checkers can open records, KYC dossiers, and loans
    const allNeutralViewPermissions = SYSTEM_PERMISSIONS.filter(
      (p) => p.makerCheckerRole === "NEUTRAL" && !p.isAdministrative
    ).map((p) => p.code);

    const allMakerPermissions = SYSTEM_PERMISSIONS.filter(
      (p) => p.makerCheckerRole === "MAKER" && !p.isAdministrative
    ).map((p) => p.code);

    const allCheckerOperationalPermissions = SYSTEM_PERMISSIONS.filter(
      (p) =>
        p.makerCheckerRole === "CHECKER" &&
        !p.isAdministrative &&
        p.code !== "accounting.period.close"
    ).map((p) => p.code);

    // Operational role definitions seeded as selectable Roles on staff creation
    const operationalRoleDefs: Array<{
      code: string;
      name: string;
      description: string;
      permissions: string[];
    }> = [
      {
        code: "MAKER",
        name: "Maker",
        description:
          "Prepares and submits customers, KYC uploads, loan applications, collections, savings, and expenses (includes required View permissions).",
        permissions: [...allNeutralViewPermissions, ...allMakerPermissions],
      },
      {
        code: "CHECKER",
        name: "Checker",
        description:
          "Independently reviews, verifies, approves, and posts operational items under maker-checker separation (includes required View permissions).",
        permissions: [...allNeutralViewPermissions, ...allCheckerOperationalPermissions],
      },
      {
        code: "BRANCH_MANAGER",
        name: "Branch Manager",
        description:
          "Supervises branch operations, reviews loan proposals, approves disbursements and expenses, and views reports.",
        permissions: [
          ...allNeutralViewPermissions,
          "customer.kyc.verify",
          "customer.kyc.reject",
          "customer.approve",
          "loan.application.verify",
          "loan.application.approve",
          "loan.disbursement.approve",
          "loan.disbursement.post",
          "loan.account.close",
          "collection.record.verify",
          "collection.record.approve",
          "collection.receipt.reverse",
          "savings.transaction.verify",
          "savings.withdrawal.approve",
          "expense.approve",
          "expense.payment.record",
          "deposit.interest.post",
          "report.export",
          "document.download",
        ],
      },
      {
        code: "ACCOUNTANT",
        name: "Accountant",
        description:
          "Reviews general ledger, cashbook, daybook, daily sheet, expenses, and financial reconciliation reports.",
        permissions: [
          ...allNeutralViewPermissions,
          "accounting.ledger.read",
          "accounting.period.close",
          "expense.approve",
          "expense.payment.record",
          "report.export",
          "document.download",
        ],
      },
      {
        code: "CASHIER",
        name: "Cashier",
        description:
          "Receives and posts collections, savings deposits, and approved expense payments.",
        permissions: [
          "customer.list.view",
          "customer.detail.view",
          "loan.account.read",
          "collection.record.view",
          "collection.receipt.create",
          "collection.sheet.manage",
          "savings.account.view",
          "savings.deposit.create",
          "savings.withdrawal.create",
          "expense.view",
          "expense.payment.record",
          "accounting.ledger.read",
          "document.print",
        ],
      },
      ...REUSABLE_PERMISSION_PROFILES.map((p) => ({
        code: p.code,
        name: p.name,
        description: p.description,
        permissions: p.permissions,
      })),
    ];

    for (const roleDef of operationalRoleDefs) {
      const role = await prisma.role.upsert({
        where: {
          organizationId_code: {
            organizationId: org.id,
            code: roleDef.code,
          },
        },
        update: {
          name: roleDef.name,
          description: roleDef.description,
        },
        create: {
          organizationId: org.id,
          code: roleDef.code,
          name: roleDef.name,
          description: roleDef.description,
          isSystem: false,
        },
      });

      await linkRolePermissions(role.id, roleDef.permissions);
    }

    // 3. Upsert Reusable Permission Profiles
    for (const profileDef of REUSABLE_PERMISSION_PROFILES) {
      const profile = await prisma.permissionProfile.upsert({
        where: {
          organizationId_code: {
            organizationId: org.id,
            code: profileDef.code,
          },
        },
        update: {
          name: profileDef.name,
          description: profileDef.description,
        },
        create: {
          organizationId: org.id,
          code: profileDef.code,
          name: profileDef.name,
          description: profileDef.description,
          isSystem: true,
        },
      });

      // Link permissions to profile
      for (const pCode of profileDef.permissions) {
        const permId = permMap.get(pCode);
        if (permId) {
          await prisma.permissionProfilePermission.upsert({
            where: {
              profileId_permissionId: {
                profileId: profile.id,
                permissionId: permId,
              },
            },
            update: {},
            create: {
              profileId: profile.id,
              permissionId: permId,
            },
          });
        }
      }
    }
  }
}

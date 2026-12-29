import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/permissions/auth-guard";
import {
  getTermDepositAccounts,
  openTermDepositAccount,
} from "@/modules/term-deposits/term-deposit-service";
import { AppError } from "@/lib/errors/app-error";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const productType = searchParams.get("productType") as "FD" | "RD" | undefined;
    const status = searchParams.get("status") || undefined;
    const search = searchParams.get("search") || undefined;
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const offset = parseInt(searchParams.get("offset") || "0", 10);

    const result = await getTermDepositAccounts(user, {
      productType,
      status,
      search,
      limit,
      offset,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    console.error("Term deposit accounts GET error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: "Failed to fetch term deposit accounts" } },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      );
    }

    const body = await req.json();

    const sanitizedBody = {
      ...body,
      organizationId: user.organizationId,
      nomineeName: body.nomineeName && typeof body.nomineeName === "string" && body.nomineeName.trim() ? body.nomineeName.trim() : undefined,
      nomineeRelation: body.nomineeRelation && typeof body.nomineeRelation === "string" && body.nomineeRelation.trim() ? body.nomineeRelation.trim() : undefined,
      cashAccountId: body.cashAccountId && typeof body.cashAccountId === "string" && body.cashAccountId.trim() ? body.cashAccountId.trim() : undefined,
      depositDate: body.depositDate && typeof body.depositDate === "string" && body.depositDate.trim() ? body.depositDate.trim() : undefined,
      maturityDate: body.maturityDate && typeof body.maturityDate === "string" && body.maturityDate.trim() ? body.maturityDate.trim() : undefined,
      interestRate: body.interestRate !== undefined && body.interestRate !== null && String(body.interestRate).trim() ? String(body.interestRate).trim() : undefined,
      projectedMaturityValue: body.projectedMaturityValue !== undefined && body.projectedMaturityValue !== null && String(body.projectedMaturityValue).trim() ? String(body.projectedMaturityValue).trim() : undefined,
      termMonths: body.termMonths ? parseInt(String(body.termMonths), 10) : undefined,
    };

    const account = await openTermDepositAccount(user, sanitizedBody);

    return NextResponse.json(account, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    if (typeof err === "object" && err !== null && "statusCode" in err && "code" in err) {
      const e = err as { statusCode: number; code: string; message: string; details?: unknown };
      return NextResponse.json(
        { error: { code: e.code, message: e.message, details: e.details } },
        { status: e.statusCode }
      );
    }
    console.error("Open term deposit account POST error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: (err as Error)?.message || "Failed to open term deposit account" } },
      { status: 500 }
    );
  }
}


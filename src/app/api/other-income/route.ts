import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/permissions/auth-guard";
import {
  getOtherIncomeEntries,
  OtherIncomeStatus,
  OtherIncomeType,
  submitOtherIncomeRequest,
} from "@/modules/other-income/other-income-service";
import { AppError } from "@/lib/errors/app-error";

const ALLOWED_STATUS = new Set(["ALL", "PENDING_APPROVAL", "APPROVED", "REJECTED"]);
const ALLOWED_TYPES = new Set(["ALL", "INVESTING", "SERVICE_CHARGE", "MISCELLANEOUS"]);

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
    const rawStatus = searchParams.get("status") || "ALL";
    const rawType = searchParams.get("incomeType") || "ALL";
    const search = searchParams.get("search") || undefined;
    const rawLimit = Number.parseInt(searchParams.get("limit") || "200", 10);

    const status = ALLOWED_STATUS.has(rawStatus)
      ? (rawStatus as "ALL" | OtherIncomeStatus)
      : "ALL";
    const incomeType = ALLOWED_TYPES.has(rawType)
      ? (rawType as "ALL" | OtherIncomeType)
      : "ALL";
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : 200;

    const items = await getOtherIncomeEntries(user, { status, incomeType, search, limit });
    return NextResponse.json({ items });
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    console.error("Other income GET error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: "Failed to load other income entries" } },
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

    const body = await req.json().catch(() => ({}));
    const created = await submitOtherIncomeRequest(user, {
      ...body,
      organizationId: user.organizationId,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    console.error("Other income POST error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: "Failed to submit other income request" } },
      { status: 500 }
    );
  }
}

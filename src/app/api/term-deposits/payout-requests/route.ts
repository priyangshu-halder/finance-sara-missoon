import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/permissions/auth-guard";
import {
  getMaturityPayoutRequests,
  MaturityPayoutRequestStatus,
  requestTermDepositMaturityPayout,
} from "@/modules/term-deposits/term-deposit-service";
import { AppError } from "@/lib/errors/app-error";

const ALLOWED_STATUS_FILTERS = new Set(["ALL", "PENDING_APPROVAL", "APPROVED", "REJECTED"]);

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
    const status = ALLOWED_STATUS_FILTERS.has(rawStatus)
      ? (rawStatus as "ALL" | MaturityPayoutRequestStatus)
      : "ALL";
    const rawLimit = Number.parseInt(searchParams.get("limit") || "200", 10);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : 200;

    const items = await getMaturityPayoutRequests(user, { status, limit });
    return NextResponse.json({ items });
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    console.error("Maturity payout requests GET error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: "Failed to load maturity payout requests" } },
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
    const created = await requestTermDepositMaturityPayout(user, {
      ...body,
      organizationId: user.organizationId,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    console.error("Maturity payout request POST error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: "Failed to submit maturity payout request" } },
      { status: 500 }
    );
  }
}

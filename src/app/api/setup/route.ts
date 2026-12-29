import { NextRequest, NextResponse } from "next/server";
import { completeInitialSetup, setupInputSchema } from "@/modules/setup/setup-service";
import { handleApiError } from "@/lib/errors/api-response";
import { enforceRateLimit } from "@/lib/security/rate-limiter";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ipAddress = req.headers.get("x-forwarded-for") || req.ip || undefined;
    enforceRateLimit(`system_setup:${ipAddress || "client"}`, {
      windowMs: 60_000,
      maxRequests: 5,
    });

    const body = await req.json();
    const parsed = setupInputSchema.safeParse({
      ...body,
      organizationCode:
        typeof body?.organizationCode === "string"
          ? body.organizationCode.trim().toUpperCase()
          : body?.organizationCode,
      branchCode:
        typeof body?.branchCode === "string"
          ? body.branchCode.trim().toUpperCase()
          : body?.branchCode,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.errors.map((e) => e.message).join("; "),
            details: parsed.error.errors,
          },
        },
        { status: 400 }
      );
    }

    const result = await completeInitialSetup(parsed.data, ipAddress);

    return NextResponse.json(
      {
        success: true,
        ...result,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return handleApiError(err, "Failed to complete application setup");
  }
}

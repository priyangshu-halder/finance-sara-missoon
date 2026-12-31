import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/permissions/auth-guard";
import { approveSavingsTransaction } from "@/modules/savings/savings-service";
import { handleApiError } from "@/lib/errors/api-response";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const transaction = await approveSavingsTransaction(user, {
      ...body,
      organizationId: user.organizationId,
      transactionId: params.id,
    });

    return NextResponse.json(transaction);
  } catch (err: unknown) {
    return handleApiError(err, "Failed to approve savings transaction");
  }
}

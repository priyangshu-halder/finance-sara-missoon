import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, requireAnyPermission } from "@/lib/permissions/auth-guard";
import { prisma } from "@/lib/db/prisma";
import { handleApiError } from "@/lib/errors/api-response";
import { readStoredFile } from "@/lib/storage/storage-provider";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string; docId: string } }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      );
    }

    requireAnyPermission(
      user,
      "savings.account.view",
      "savings.account.create",
      "savings.account.manage",
      "savings.transaction.verify",
      "savings.withdrawal.approve"
    );

    const doc = await prisma.savingsAccountDocument.findFirst({
      where: {
        id: params.docId,
        accountId: params.id,
        organizationId: user.organizationId,
      },
    });

    if (!doc) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Savings account document not found" } },
        { status: 404 }
      );
    }

    const buffer = await readStoredFile(doc.storagePath);
    const isDownload = req.nextUrl.searchParams.get("download") === "true";
    const filename = doc.fileName || `savings_doc_${doc.id}`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": doc.mimeType || "application/octet-stream",
        "Content-Length": buffer.length.toString(),
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": isDownload
          ? `attachment; filename="${filename}"`
          : `inline; filename="${filename}"`,
      },
    });
  } catch (err: unknown) {
    return handleApiError(err, "Failed to retrieve savings account document");
  }
}

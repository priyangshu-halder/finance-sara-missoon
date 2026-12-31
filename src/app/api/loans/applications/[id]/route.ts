import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/permissions/auth-guard";
import {
  updateLoanApplicationDraft,
  deleteLoanApplicationDraft,
  UploadedDocumentFile,
} from "@/modules/loans/loan-application-service";
import { handleApiError } from "@/lib/errors/api-response";

export const dynamic = "force-dynamic";

export async function PATCH(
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

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const files: UploadedDocumentFile[] = [];
      const payload: Record<string, unknown> = {};

      formData.forEach((value, key) => {
        if (key !== "documents" && typeof value === "string" && value !== "") {
          payload[key] = value;
        }
      });

      const fileEntries = formData.getAll("documents");
      for (const entry of fileEntries) {
        if (entry instanceof File && entry.size > 0) {
          const buffer = Buffer.from(await entry.arrayBuffer());
          files.push({
            fileName: entry.name,
            mimeType: entry.type || "application/octet-stream",
            buffer,
          });
        }
      }

      const application = await updateLoanApplicationDraft(user, params.id, payload, files);
      return NextResponse.json({ success: true, application });
    }

    const body = await req.json();
    const application = await updateLoanApplicationDraft(user, params.id, body);
    return NextResponse.json({ success: true, application });
  } catch (err: unknown) {
    return handleApiError(err, "Failed to update draft loan application");
  }
}

export async function DELETE(
  _req: NextRequest,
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

    const result = await deleteLoanApplicationDraft(user, params.id);
    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err, "Failed to delete draft loan application");
  }
}

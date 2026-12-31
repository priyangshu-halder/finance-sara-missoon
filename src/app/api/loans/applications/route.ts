import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/permissions/auth-guard";
import {
  createLoanApplication,
  getLoanApplications,
  UploadedDocumentFile,
} from "@/modules/loans/loan-application-service";
import { AppError, ValidationError } from "@/lib/errors/app-error";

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
    const status = searchParams.get("status") || undefined;
    const customerId = searchParams.get("customerId") || undefined;
    const search = searchParams.get("search") || undefined;
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const offset = parseInt(searchParams.get("offset") || "0", 10);

    const result = await getLoanApplications(user, {
      status,
      customerId,
      search,
      limit,
      offset,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    console.error("Loan applications fetch error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: "Failed to fetch loan applications" } },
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

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const files: UploadedDocumentFile[] = [];
      const payload: Record<string, unknown> = {
        organizationId: user.organizationId,
      };

      formData.forEach((value, key) => {
        if (key !== "documents" && typeof value === "string") {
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

      if (files.length === 0) {
        throw new ValidationError("At least one application or supporting document must be uploaded");
      }

      const application = await createLoanApplication(user, payload as any, files);
      return NextResponse.json({ success: true, application }, { status: 201 });
    }

    throw new ValidationError("At least one application or supporting document must be uploaded");
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    console.error("Loan application create error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: "Failed to create loan application" } },
      { status: 500 }
    );
  }
}



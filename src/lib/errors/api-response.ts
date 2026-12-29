import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, ConflictError, NotFoundError } from "./app-error";

function getPrismaErrorCode(err: unknown): string | null {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code: unknown }).code;
    if (typeof code === "string") {
      return code;
    }
  }
  return null;
}

function getErrorName(err: unknown): string | null {
  if (typeof err === "object" && err !== null && "name" in err) {
    const name = (err as { name: unknown }).name;
    if (typeof name === "string") {
      return name;
    }
  }
  return null;
}

export function isPrismaMissingTableError(err: unknown): boolean {
  const code = getPrismaErrorCode(err);
  return code === "P2021" || code === "P2022";
}

export function isPrismaConnectionError(err: unknown): boolean {
  const code = getPrismaErrorCode(err);
  const name = getErrorName(err);
  return (
    name === "PrismaClientInitializationError" ||
    code === "P1000" ||
    code === "P1001" ||
    code === "P1002" ||
    code === "P1003" ||
    code === "P1008" ||
    code === "P1017"
  );
}

export function handleApiError(err: unknown, defaultMessage = "An unexpected error occurred"): NextResponse {
  if (err instanceof AppError) {
    return NextResponse.json(err.toJSON(), { status: err.statusCode });
  }

  // Zod Validation Error
  if (err instanceof ZodError) {
    const message = err.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ");
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message,
          details: err.errors,
        },
      },
      { status: 400 }
    );
  }

  const prismaCode = getPrismaErrorCode(err);

  // Prisma Missing Table / Unmigrated Column (P2021, P2022)
  if (isPrismaMissingTableError(err)) {
    console.error("Database schema not initialized:", err);
    return NextResponse.json(
      {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message:
            "Database tables are not initialized. Please run database migrations (npx prisma migrate deploy) and try again.",
        },
      },
      { status: 503 }
    );
  }

  // Prisma Connection / Initialization Error
  if (isPrismaConnectionError(err)) {
    console.error("Database connection error:", err);
    return NextResponse.json(
      {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message:
            "Unable to connect to the database. Please verify DATABASE_URL and ensure MySQL is reachable.",
        },
      },
      { status: 503 }
    );
  }

  // Prisma Unique Constraint Violation (P2002)
  if (prismaCode === "P2002") {
    const target = (err as { meta?: { target?: string[] | string } }).meta?.target;
    const fieldName = Array.isArray(target) ? target.join(", ") : target ? String(target) : "unique field";
    const conflict = new ConflictError(`A record with this ${fieldName} already exists.`);
    return NextResponse.json(conflict.toJSON(), { status: 409 });
  }

  // Prisma Transaction Write Conflict / Serialization Failure (P2034)
  if (prismaCode === "P2034") {
    const conflict = new ConflictError("Concurrent update conflict. Please retry.");
    return NextResponse.json(conflict.toJSON(), { status: 409 });
  }

  // Prisma Record Not Found (P2025)
  if (prismaCode === "P2025") {
    const notFound = new NotFoundError("Requested record not found");
    return NextResponse.json(notFound.toJSON(), { status: 404 });
  }

  console.error("Unhandled API error:", err);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: defaultMessage,
      },
    },
    { status: 500 }
  );
}


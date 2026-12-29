import { describe, it, expect } from "vitest";
import { handleApiError } from "./api-response";
import { ConflictError, SetupRequiredError } from "./app-error";

describe("API Error Handler & Prisma Error Mapping (SEC-02)", () => {
  it("translates AppError instances into JSON responses with exact status code", async () => {
    const err = new ConflictError("Receipt number already exists");
    const response = handleApiError(err);

    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error.code).toBe("CONFLICT");
    expect(body.error.message).toBe("Receipt number already exists");
  });

  it("maps Prisma P2002 unique constraint violations to 409 Conflict", async () => {
    const prismaError = {
      code: "P2002",
      meta: { target: ["receiptNumber"] },
      message: "Unique constraint failed on the constraint: `receiptNumber`",
    };

    const response = handleApiError(prismaError);
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error.code).toBe("CONFLICT");
    expect(body.error.message).toContain("receiptNumber");
  });

  it("maps Prisma P2025 record not found to 404 Not Found", async () => {
    const prismaError = {
      code: "P2025",
      message: "Record to update not found.",
    };

    const response = handleApiError(prismaError);
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("maps Prisma P2021 missing table errors to 503 SERVICE_UNAVAILABLE without leaking internals", async () => {
    const prismaError = {
      code: "P2021",
      message: "The table `finance_prod.organizations` does not exist in the current database.",
    };

    const response = handleApiError(prismaError);
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.message).toContain("migrations");
    expect(JSON.stringify(body)).not.toContain("finance_prod");
  });

  it("maps Prisma P1001 connection errors to 503 SERVICE_UNAVAILABLE", async () => {
    const prismaError = {
      code: "P1001",
      name: "PrismaClientInitializationError",
      message: "Can't reach database server at secret-host:3306",
    };

    const response = handleApiError(prismaError);
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(JSON.stringify(body)).not.toContain("secret-host");
  });

  it("maps SetupRequiredError to 409 SETUP_REQUIRED", async () => {
    const response = handleApiError(new SetupRequiredError());
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error.code).toBe("SETUP_REQUIRED");
  });

  it("sanitizes unexpected internal exceptions and returns 500 without leaking stack traces", async () => {
    const unhandledError = new Error("Database password in /etc/secret leaked");
    const response = handleApiError(unhandledError, "Custom failure message");

    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error.code).toBe("INTERNAL_SERVER_ERROR");
    expect(body.error.message).toBe("Custom failure message");
    expect(JSON.stringify(body)).not.toContain("password");
  });
});


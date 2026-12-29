import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/permissions/auth-guard";
import { updateDepositProduct } from "@/modules/term-deposits/term-deposit-service";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";

export async function GET(
  req: NextRequest,
  context: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      );
    }

    const { id } = await Promise.resolve(context.params);
    const product = await prisma.depositProduct.findUnique({
      where: { id },
    });

    if (!product || product.organizationId !== user.organizationId) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Deposit product not found" } },
        { status: 404 }
      );
    }

    return NextResponse.json(product);
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    console.error("Deposit product GET error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: "Failed to fetch deposit product" } },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      );
    }

    const { id } = await Promise.resolve(context.params);
    const body = await req.json();
    const updated = await updateDepositProduct(user, id, body);

    return NextResponse.json(updated);
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(err.toJSON(), { status: err.statusCode });
    }
    console.error("Deposit product PUT error:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message: "Failed to update deposit product" } },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } | Promise<{ id: string }> }
) {
  return PUT(req, context);
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";

/**
 * DELETE /api/guest-passes/[id]
 * Resident revokes an active unused guest pass for their flat.
 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await requireAuth("resident", "secretary");
  if (error || !user) return error;

  const { id } = await params;

  const pass = await prisma.guestPass.findUnique({ where: { id } });
  if (!pass) {
    return NextResponse.json({ error: "Guest pass not found" }, { status: 404 });
  }

  if (user.role === "resident" && pass.flatId !== user.flatId) {
    return NextResponse.json({ error: "Forbidden: pass belongs to another flat" }, { status: 403 });
  }

  if (pass.status === "used") {
    return NextResponse.json(
      { error: "Cannot revoke a pass that has already been used" },
      { status: 409 }
    );
  }

  if (pass.status !== "active") {
    return NextResponse.json(
      { error: `Pass is already ${pass.status}` },
      { status: 409 }
    );
  }

  const updated = await prisma.guestPass.update({
    where: { id },
    data: { status: "revoked" },
  });

  return NextResponse.json({ success: true, pass: updated });
}

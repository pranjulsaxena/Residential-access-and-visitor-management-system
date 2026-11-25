import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { updateGuardSchema } from "@/lib/validators";
import bcrypt from "bcryptjs";

// PUT /api/guards/[id] — update guard details, gate assignment, or password
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth("secretary");
  if (error) return error;

  const { id } = await params;
  const body = await req.json();
  const parsed = updateGuardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { password, assignedGateId, phone, username, name, isActive } = parsed.data;

  if (username) {
    const conflict = await db.guard.findFirst({
      where: { username: username.trim(), NOT: { id } },
    });
    if (conflict) {
      return NextResponse.json({ error: "Username already in use by another guard" }, { status: 409 });
    }
  }

  const updated = await db.guard.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(username !== undefined ? { username: username.trim() } : {}),
      ...(phone !== undefined ? { phone: phone?.trim() || null } : {}),
      ...(assignedGateId !== undefined ? { assignedGateId: assignedGateId || null } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(password ? { passwordHash: await bcrypt.hash(password, 12) } : {}),
    },
    include: { assignedGate: { select: { id: true, name: true, location: true } } },
  });

  const { passwordHash: _, ...safe } = updated;
  return NextResponse.json(safe);
}

// DELETE /api/guards/[id] — soft-deactivate guard to preserve audit history
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth("secretary");
  if (error) return error;

  const { id } = await params;
  await db.guard.update({
    where: { id },
    data: { isActive: false },
  });

  return NextResponse.json({ success: true });
}

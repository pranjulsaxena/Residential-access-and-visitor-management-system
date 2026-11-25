import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { updateStaffSchema } from "@/lib/validators";

// PUT /api/staff/[id] — update staff details and time-window policy
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth("secretary", "resident");
  if (error) return error;

  const { id } = await params;
  const body = await req.json();
  const parsed = updateStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { name, phone, role, clearanceLevel, allowedTimeWindow } = parsed.data;

  const updated = await db.staff.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(phone !== undefined ? { phone: phone?.trim() || null } : {}),
      ...(role !== undefined ? { role } : {}),
      ...(clearanceLevel !== undefined ? { clearanceLevel } : {}),
      ...(allowedTimeWindow !== undefined
        ? { allowedTimeWindow: allowedTimeWindow ?? { start: "06:00", end: "22:00" } }
        : {}),
    },
    include: {
      flatAssignments: {
        include: { flat: { select: { id: true, flatNumber: true, building: true } } },
      },
      faceProfiles: { select: { id: true, photoUrl: true, createdAt: true } },
    },
  });

  return NextResponse.json(updated);
}

// DELETE /api/staff/[id] — soft delete
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth("secretary", "resident");
  if (error) return error;

  const { id } = await params;
  await db.staff.update({ where: { id }, data: { isActive: false } });
  return NextResponse.json({ success: true });
}

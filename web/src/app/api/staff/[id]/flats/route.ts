import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { staffFlatAssignmentSchema } from "@/lib/validators";

/**
 * POST /api/staff/[id]/flats
 * Link an existing active domestic staff member to an additional flat.
 * Residents can only link to their own flat; secretaries can link to any flat.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await requireAuth("secretary", "resident");
  if (error || !user) return error;

  const { id: staffId } = await params;
  const body = await req.json().catch(() => ({}));
  const parsed = staffFlatAssignmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const targetFlatId = user.role === "resident" ? user.flatId : parsed.data.flatId || user.flatId;
  if (!targetFlatId) {
    return NextResponse.json({ error: "flatId is required" }, { status: 400 });
  }

  const staff = await db.staff.findFirst({ where: { id: staffId, isActive: true } });
  if (!staff) {
    return NextResponse.json({ error: "Staff member not found" }, { status: 404 });
  }

  const existing = await db.staffFlatAssignment.findUnique({
    where: { staffId_flatId: { staffId, flatId: targetFlatId } },
  });
  if (existing) {
    return NextResponse.json({ error: "Staff is already assigned to this flat" }, { status: 409 });
  }

  await db.staffFlatAssignment.create({
    data: { staffId, flatId: targetFlatId },
  });

  const updated = await db.staff.findUnique({
    where: { id: staffId },
    include: {
      flatAssignments: {
        include: { flat: { select: { id: true, flatNumber: true, building: true } } },
      },
    },
  });

  return NextResponse.json(updated, { status: 201 });
}

/**
 * DELETE /api/staff/[id]/flats?flatId=...
 * Remove a flat assignment from a staff member.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await requireAuth("secretary", "resident");
  if (error || !user) return error;

  const { id: staffId } = await params;
  const queryFlatId = req.nextUrl.searchParams.get("flatId");
  const targetFlatId = user.role === "resident" ? user.flatId : queryFlatId || user.flatId;

  if (!targetFlatId) {
    return NextResponse.json({ error: "flatId is required" }, { status: 400 });
  }

  await db.staffFlatAssignment.deleteMany({
    where: { staffId, flatId: targetFlatId },
  });

  const updated = await db.staff.findUnique({
    where: { id: staffId },
    include: {
      flatAssignments: {
        include: { flat: { select: { id: true, flatNumber: true, building: true } } },
      },
    },
  });

  return NextResponse.json(updated);
}

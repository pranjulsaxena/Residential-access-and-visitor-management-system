import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { createStaffSchema } from "@/lib/validators";

// GET /api/staff — filter by ?registeredById= or ?flatId=
export async function GET(req: NextRequest) {
  const { error } = await requireAuth("secretary", "guard", "resident");
  if (error) return error;

  const registeredById = req.nextUrl.searchParams.get("registeredById");
  const flatId = req.nextUrl.searchParams.get("flatId");

  const staff = await db.staff.findMany({
    where: {
      isActive: true,
      ...(registeredById ? { registeredById } : {}),
      ...(flatId ? { flatAssignments: { some: { flatId } } } : {}),
    },
    include: {
      registeredBy: { select: { name: true, flat: { select: { id: true, flatNumber: true, building: true } } } },
      flatAssignments: {
        include: { flat: { select: { id: true, flatNumber: true, building: true } } },
      },
      faceProfiles: { select: { id: true, createdAt: true, photoUrl: true } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(staff);
}

// POST /api/staff
export async function POST(req: NextRequest) {
  const { error, user } = await requireAuth("secretary", "resident");
  if (error || !user) return error;

  const body = await req.json();
  const parsed = createStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { registeredById, flatId: explicitFlatId, ...staffData } = parsed.data;
  const effectiveRegistrarId = registeredById || user.id;

  // Resolve target flat from explicit flatId or registrar's flat
  let targetFlatId = explicitFlatId;
  if (!targetFlatId) {
    const registrar = await db.resident.findUnique({
      where: { id: effectiveRegistrarId },
      select: { flatId: true },
    });
    targetFlatId = registrar?.flatId;
  }

  if (!targetFlatId) {
    return NextResponse.json({ error: "Target flat or resident not found" }, { status: 404 });
  }

  const staff = await db.staff.create({
    data: {
      name: staffData.name.trim(),
      phone: staffData.phone?.trim() || null,
      role: staffData.role,
      clearanceLevel: staffData.clearanceLevel || "flat",
      allowedTimeWindow: staffData.allowedTimeWindow ?? undefined,
      registeredById: effectiveRegistrarId,
      flatAssignments: {
        create: { flatId: targetFlatId },
      },
    },
    include: {
      flatAssignments: {
        include: { flat: { select: { id: true, flatNumber: true, building: true } } },
      },
    },
  });

  return NextResponse.json(staff, { status: 201 });
}

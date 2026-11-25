import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { createFlatSchema } from "@/lib/validators";

// GET /api/flats — list all flats with active resident count
export async function GET() {
  const { error } = await requireAuth("secretary", "guard", "resident");
  if (error) return error;

  const flats = await db.flat.findMany({
    include: {
      residents: {
        where: { status: "active" },
        select: { id: true, name: true, isPrimary: true, role: true },
      },
      _count: { select: { visits: true, guestPasses: true } },
    },
    orderBy: { flatNumber: "asc" },
  });

  return NextResponse.json(flats);
}

// POST /api/flats — secretary only
export async function POST(req: NextRequest) {
  const { error } = await requireAuth("secretary");
  if (error) return error;

  const body = await req.json();
  const parsed = createFlatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const flatNumber = parsed.data.flatNumber.trim();
  const existing = await db.flat.findUnique({ where: { flatNumber } });
  if (existing) {
    return NextResponse.json({ error: `Flat ${flatNumber} already exists` }, { status: 409 });
  }

  const flat = await db.flat.create({
    data: {
      flatNumber,
      building: parsed.data.building?.trim() || null,
      floor: parsed.data.floor ?? null,
    },
  });

  return NextResponse.json(flat, { status: 201 });
}

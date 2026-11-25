import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { createGateSchema } from "@/lib/validators";

// GET /api/gates — list gates (guards, residents, secretary)
export async function GET() {
  const { error } = await requireAuth("secretary", "guard", "resident");
  if (error) return error;

  const gates = await db.gate.findMany({
    include: {
      _count: { select: { guards: { where: { isActive: true } }, entryLogs: true } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(gates);
}

// POST /api/gates — secretary only
export async function POST(req: NextRequest) {
  const { error } = await requireAuth("secretary");
  if (error) return error;

  const body = await req.json();
  const parsed = createGateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const gate = await db.gate.create({
    data: {
      name: parsed.data.name.trim(),
      location: parsed.data.location?.trim() || null,
      isActive: parsed.data.isActive,
    },
  });

  return NextResponse.json(gate, { status: 201 });
}

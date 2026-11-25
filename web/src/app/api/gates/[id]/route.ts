import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { updateGateSchema } from "@/lib/validators";

// PUT /api/gates/[id] — secretary updates gate
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth("secretary");
  if (error) return error;

  const { id } = await params;
  const body = await req.json();
  const parsed = updateGateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const gate = await db.gate.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name.trim() } : {}),
      ...(parsed.data.location !== undefined ? { location: parsed.data.location?.trim() || null } : {}),
      ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
    },
  });

  return NextResponse.json(gate);
}

// DELETE /api/gates/[id] — soft-deactivate gate to preserve EntryLog/Visit audit links
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth("secretary");
  if (error) return error;

  const { id } = await params;
  await db.gate.update({
    where: { id },
    data: { isActive: false },
  });

  return NextResponse.json({ success: true });
}

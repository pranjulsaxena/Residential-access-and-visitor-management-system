import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-utils";

function generatePassCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// GET /api/guest-passes — list passes for the resident's flat
export async function GET() {
  const { error, user } = await requireAuth("resident");
  if (error) return error;

  const resident = await prisma.resident.findFirst({
    where: { username: user!.username as string },
    select: { id: true, flatId: true },
  });
  if (!resident) {
    return NextResponse.json({ error: "Resident not found" }, { status: 404 });
  }

  // Auto-expire passes that are past validUntil
  await prisma.guestPass.updateMany({
    where: {
      flatId: resident.flatId,
      status: "active",
      validUntil: { lt: new Date() },
    },
    data: { status: "expired" },
  });

  const passes = await prisma.guestPass.findMany({
    where: { flatId: resident.flatId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json(passes);
}

// POST /api/guest-passes — create a new pass
export async function POST(req: NextRequest) {
  const { error, user } = await requireAuth("resident");
  if (error) return error;

  const resident = await prisma.resident.findFirst({
    where: { username: user!.username as string },
    select: { id: true, flatId: true, name: true },
  });
  if (!resident) {
    return NextResponse.json({ error: "Resident not found" }, { status: 404 });
  }

  const body = await req.json();
  const { guestName, guestPhone, purpose, validFrom, validUntil } = body;

  if (!guestName || !validUntil) {
    return NextResponse.json(
      { error: "guestName and validUntil are required" },
      { status: 400 }
    );
  }

  const until = new Date(validUntil);
  if (until <= new Date()) {
    return NextResponse.json(
      { error: "validUntil must be in the future" },
      { status: 400 }
    );
  }

  // Generate a unique 6-digit pass code
  let passCode: string;
  let attempts = 0;
  do {
    passCode = generatePassCode();
    const existing = await prisma.guestPass.findUnique({ where: { passCode } });
    if (!existing) break;
    attempts++;
  } while (attempts < 10);

  const pass = await prisma.guestPass.create({
    data: {
      flatId: resident.flatId,
      createdBy: resident.id,
      guestName,
      guestPhone: guestPhone || null,
      passCode: passCode!,
      validFrom: validFrom ? new Date(validFrom) : new Date(),
      validUntil: until,
      purpose: purpose || null,
      status: "active",
    },
  });

  return NextResponse.json(pass, { status: 201 });
}

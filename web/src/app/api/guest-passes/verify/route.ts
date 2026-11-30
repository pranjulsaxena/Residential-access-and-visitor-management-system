import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";

// POST /api/guest-passes/verify — guard verifies an OTP pass code
export async function POST(req: NextRequest) {
  const { error, user } = await requireAuth("guard");
  if (error) return error;

  const { passCode } = await req.json();
  if (!passCode || String(passCode).length !== 6) {
    return NextResponse.json(
      { error: "A 6-digit pass code is required" },
      { status: 400 }
    );
  }

  const pass = await prisma.guestPass.findUnique({
    where: { passCode: String(passCode) },
    include: { flat: { select: { flatNumber: true, building: true } } },
  });

  if (!pass) {
    return NextResponse.json(
      { error: "Invalid pass code — no matching guest pass found" },
      { status: 404 }
    );
  }

  const now = new Date();

  if (pass.status === "used") {
    return NextResponse.json(
      { error: "This pass has already been used" },
      { status: 409 }
    );
  }

  if (pass.status === "revoked") {
    return NextResponse.json(
      { error: "This pass has been revoked by the resident" },
      { status: 410 }
    );
  }

  if (pass.status === "expired" || pass.validUntil < now) {
    await prisma.guestPass.update({
      where: { id: pass.id },
      data: { status: "expired" },
    });
    return NextResponse.json(
      { error: "This pass has expired" },
      { status: 410 }
    );
  }

  if (pass.validFrom > now) {
    return NextResponse.json(
      {
        error: `This pass is not valid yet. It becomes valid at ${pass.validFrom.toLocaleString("en-IN")}`,
      },
      { status: 409 }
    );
  }

  // Get assigned gate from guard session or DB
  const gateId =
    user!.gateId ||
    (
      await prisma.guard.findUnique({
        where: { id: user!.id },
        select: { assignedGateId: true },
      })
    )?.assignedGateId;

  if (!gateId) {
    return NextResponse.json(
      { error: "Guard has no assigned gate" },
      { status: 400 }
    );
  }

  // Create entry log
  const entryLog = await prisma.entryLog.create({
    data: {
      personType: "visitor",
      personId: pass.id,
      gateId: gateId,
      guardId: user!.id,
      method: "GUEST_PASS",
      confidence: 1.0,
    },
  });

  // Mark the pass as used
  await prisma.guestPass.update({
    where: { id: pass.id },
    data: { status: "used", usedAt: now },
  });

  const flatDisplay = pass.flat
    ? `${pass.flat.building ? pass.flat.building + " – " : ""}${pass.flat.flatNumber}`
    : "Resident Flat";

  return NextResponse.json({
    success: true,
    guestName: pass.guestName,
    guestPhone: pass.guestPhone,
    purpose: pass.purpose,
    flat: flatDisplay,
    entryLogId: entryLog.id,
    trustLevel: 3,
    message: `Guest pass verified. ${pass.guestName} granted entry (Trust Level 3).`,
  });
}

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { createEntrySchema } from "@/lib/validators";

/**
 * POST /api/gate-ops/entry
 * Manually create an EntryLog after approval/decision or plate match
 */
export async function POST(req: NextRequest) {
  const { error, user } = await requireAuth("guard");
  if (error || !user) return error;

  const body = await req.json();
  const parsed = createEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { vehicleNumber, plateScan, ...data } = parsed.data;

  // Resolve gateId if empty or not provided
  let effectiveGateId = data.gateId;
  if (!effectiveGateId) {
    if (user.gateId) {
      effectiveGateId = user.gateId;
    } else {
      const guard = await db.guard.findUnique({
        where: { id: user.id },
        select: { assignedGateId: true },
      });
      effectiveGateId = guard?.assignedGateId || undefined;
      if (!effectiveGateId) {
        const defaultGate = await db.gate.findFirst();
        if (defaultGate) effectiveGateId = defaultGate.id;
      }
    }
  }

  if (!effectiveGateId) {
    return NextResponse.json({ error: "No gate available or assigned to guard." }, { status: 400 });
  }

  const effectiveGuardId = data.guardId || user.id;

  const entryLog = await db.entryLog.create({
    data: {
      ...data,
      gateId: effectiveGateId,
      guardId: effectiveGuardId,
      entryTime: new Date(),
      ...(vehicleNumber ? { vehicleNumber } : {}),
      ...(plateScan
        ? {
            plateScan: {
              create: {
                plateImageUrl: plateScan.plateImageUrl || plateScan.extractedNumber || "/uploads/plates/manual.jpg",
                extractedNumber: plateScan.extractedNumber || vehicleNumber || null,
                ocrConfidence: plateScan.ocrConfidence ?? null,
                manualOverride: plateScan.manualOverride ?? null,
                matchedVehicleId: plateScan.matchedVehicleId ?? null,
                verificationStatus: plateScan.verificationStatus || (plateScan.matchedVehicleId ? "verified" : "unverified"),
              },
            },
          }
        : {}),
    },
    include: {
      gate: { select: { name: true } },
      plateScan: true,
    },
  });

  return NextResponse.json({
    success: true,
    entryLogId: entryLog.id,
    entryLog,
  }, { status: 201 });
}

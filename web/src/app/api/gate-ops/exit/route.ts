import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";

/**
 * POST /api/gate-ops/exit
 * Multi-option exit checkout with full visit reconciliation:
 * - Option A: { entryLogId: string }
 * - Option B: { vehicleNumber: string }
 * - Option C: { visitId: string }
 * - Option D: { personId: string, personType: string }
 */
export async function POST(req: NextRequest) {
  const { error } = await requireAuth("guard", "secretary");
  if (error) return error;

  let body: Record<string, string>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const now = new Date();

  // ---- Option A: direct entryLogId ----
  if (body.entryLogId) {
    const entryLog = await db.entryLog.update({
      where: { id: body.entryLogId },
      data: { exitTime: now },
    });

    // Reconcile associated visit if present
    if (entryLog.visitId) {
      await db.visit.update({
        where: { id: entryLog.visitId },
        data: { status: "exited", exitedAt: now },
      });
    } else if (entryLog.personType === "visitor" && entryLog.personId !== "unknown") {
      const activeVisit = await db.visit.findFirst({
        where: { visitorId: entryLog.personId, status: "approved" },
        orderBy: { createdAt: "desc" },
      });
      if (activeVisit) {
        await db.visit.update({
          where: { id: activeVisit.id },
          data: { status: "exited", exitedAt: now },
        });
      }
    }

    if (body.visitId && body.visitId !== entryLog.visitId) {
      await db.visit.update({
        where: { id: body.visitId },
        data: { status: "exited", exitedAt: now },
      });
    }

    return NextResponse.json({ success: true, exitTime: now, entryLogId: entryLog.id });
  }

  // ---- Option B: by vehicleNumber ----
  if (body.vehicleNumber) {
    const cleanPlate = body.vehicleNumber.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const activeEntries = await db.entryLog.findMany({
      where: { exitTime: null, vehicleNumber: { not: null } },
      orderBy: { entryTime: "desc" },
    });

    const matchingEntry = activeEntries.find((e) => {
      const eClean = (e.vehicleNumber || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      return eClean === cleanPlate || e.vehicleNumber?.toUpperCase() === body.vehicleNumber.toUpperCase();
    });

    if (!matchingEntry) {
      return NextResponse.json(
        { error: `No active entry found for vehicle ${body.vehicleNumber}` },
        { status: 404 }
      );
    }

    await db.entryLog.update({
      where: { id: matchingEntry.id },
      data: { exitTime: now },
    });

    if (matchingEntry.visitId) {
      await db.visit.update({
        where: { id: matchingEntry.visitId },
        data: { status: "exited", exitedAt: now },
      });
    }

    return NextResponse.json({ success: true, entryLogId: matchingEntry.id, exitTime: now });
  }

  // ---- Option C: by visitId ----
  if (body.visitId) {
    const visit = await db.visit.update({
      where: { id: body.visitId },
      data: { status: "exited", exitedAt: now },
    });

    await db.entryLog.updateMany({
      where: {
        OR: [
          { visitId: body.visitId, exitTime: null },
          { personId: visit.visitorId || undefined, personType: "visitor", exitTime: null },
        ],
      },
      data: { exitTime: now },
    });

    return NextResponse.json({ success: true, visitId: visit.id, exitTime: now });
  }

  // ---- Option D: find most recent open entry by personId + personType ----
  if (body.personId && body.personType) {
    const entry = await db.entryLog.findFirst({
      where: { personId: body.personId, personType: body.personType, exitTime: null },
      orderBy: { entryTime: "desc" },
    });

    if (!entry) {
      return NextResponse.json(
        { error: "No active entry found for this person" },
        { status: 404 }
      );
    }

    await db.entryLog.update({ where: { id: entry.id }, data: { exitTime: now } });

    if (entry.visitId) {
      await db.visit.update({
        where: { id: entry.visitId },
        data: { status: "exited", exitedAt: now },
      });
    }

    return NextResponse.json({ success: true, entryLogId: entry.id, exitTime: now });
  }

  return NextResponse.json(
    { error: "Provide either entryLogId, vehicleNumber, visitId, or personId+personType" },
    { status: 400 }
  );
}

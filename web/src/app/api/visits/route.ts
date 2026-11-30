import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { createVisitSchema } from "@/lib/validators";

// GET /api/visits — filtered by role
export async function GET(req: NextRequest) {
  const { error, user } = await requireAuth("guard", "resident", "secretary");
  if (error) return error;

  const status = req.nextUrl.searchParams.get("status");
  const flatId = req.nextUrl.searchParams.get("flatId");
  const limit = parseInt(req.nextUrl.searchParams.get("limit") || "20");

  let where: Record<string, unknown> = {};

  if (user!.role === "resident") {
    where = { flatId: user!.flatId };
  } else if (user!.role === "guard") {
    where = { gateId: user!.gateId };
  } else if (flatId) {
    where = { flatId };
  }

  if (status) where.status = status;

  const visits = await db.visit.findMany({
    where,
    include: {
      visitor: true,
      flat: { select: { flatNumber: true, building: true } },
      gate: { select: { name: true } },
      guard: { select: { name: true } },
      approval: {
        include: { resident: { select: { name: true } } },
      },
      impersonationChecks: { select: { result: true, similarityScore: true, createdAt: true } },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return NextResponse.json(visits);
}

// POST /api/visits — guard creates a visit
export async function POST(req: NextRequest) {
  const { error, user } = await requireAuth("guard");
  if (error || !user) return error;

  const body = await req.json();
  const parsed = createVisitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const {
    gateId: rawGateId,
    guardId: rawGuardId,
    flatId,
    purpose,
    visitType,
    visitorName,
    visitorPhone,
    photoUrl,
    vehicleNumber,
    idDocument,
    impersonationCheck,
  } = parsed.data;

  const guardId = rawGuardId || user.id;
  let gateId = rawGateId || user.gateId;
  if (!gateId) {
    const guard = await db.guard.findUnique({ where: { id: guardId }, select: { assignedGateId: true } });
    gateId = guard?.assignedGateId || undefined;
  }
  if (!gateId) {
    return NextResponse.json({ error: "No gate assigned to guard" }, { status: 400 });
  }

  // Get the primary resident (or fallback to any active resident) of the flat
  const primaryResident = await db.resident.findFirst({
    where: { flatId, status: "active" },
    orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
  });

  if (!primaryResident) {
    return NextResponse.json({ error: "No primary resident found for this flat" }, { status: 404 });
  }

  // Reuse existing Visitor by exact normalized phone when available, else create a new record
  const cleanPhone = visitorPhone?.trim() || undefined;
  const result = await db.$transaction(async (tx) => {
    let visitor = cleanPhone
      ? await tx.visitor.findFirst({
          where: { phone: cleanPhone },
          orderBy: { createdAt: "desc" },
        })
      : null;

    if (visitor) {
      visitor = await tx.visitor.update({
        where: { id: visitor.id },
        data: {
          name: visitorName.trim(),
          ...(photoUrl ? { photoUrl } : {}),
        },
      });
    } else {
      visitor = await tx.visitor.create({
        data: {
          name: visitorName.trim(),
          phone: cleanPhone,
          ...(photoUrl ? { photoUrl } : {}),
        },
      });
    }

    const visit = await tx.visit.create({
      data: {
        visitorId: visitor.id,
        flatId,
        gateId,
        guardId,
        purpose,
        visitType: visitType || "visitor",
        status: "pending",
        photoUrl,
        vehicleNumber,
      },
    });

    let docRecord = null;
    if (idDocument) {
      docRecord = await tx.idDocument.create({
        data: {
          visitorId: visitor.id,
          visitId: visit.id,
          documentType: idDocument.documentType,
          idCategory: idDocument.idCategory || "other",
          extractedData: (idDocument.extractedData as object) || {},
          rawImageUrl: idDocument.rawImageUrl,
          idNumber: idDocument.idNumber || null,
          formatValid: idDocument.formatValid ?? null,
          idPhotoUrl: idDocument.idPhotoUrl || null,
        },
      });
    }

    if (impersonationCheck && docRecord) {
      await tx.impersonationCheck.create({
        data: {
          idDocumentId: docRecord.id,
          visitId: visit.id,
          livePhotoUrl: impersonationCheck.livePhotoUrl,
          idPhotoUrl: impersonationCheck.idPhotoUrl,
          similarityScore: impersonationCheck.similarityScore,
          result: impersonationCheck.result,
          guardDecision: impersonationCheck.guardDecision || null,
          ...(impersonationCheck.previousUsage
            ? { previousUsage: impersonationCheck.previousUsage as object }
            : {}),
        },
      });
    }

    const approval = await tx.approval.create({
      data: {
        visitId: visit.id,
        residentId: primaryResident.id,
        status: "pending",
      },
    });

    return { visitor, visit, approval };
  });

  return NextResponse.json(result, { status: 201 });
}

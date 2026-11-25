import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";

/**
 * GET /api/dashboard/live
 * Returns enriched list of people and vehicles currently inside the society (exitTime: null).
 * Residents only see entries associated with their own flat.
 */
export async function GET(req: NextRequest) {
  const { error, user } = await requireAuth("secretary", "guard", "resident");
  if (error || !user) return error;

  const gateIdParam = req.nextUrl.searchParams.get("gateId");

  const activeLogs = await db.entryLog.findMany({
    where: {
      exitTime: null,
      ...(gateIdParam ? { gateId: gateIdParam } : {}),
    },
    include: {
      gate: { select: { name: true, location: true } },
      guard: { select: { name: true } },
      plateScan: { select: { extractedNumber: true, matchedVehicleId: true } },
    },
    orderBy: { entryTime: "desc" },
    take: 100,
  });

  // Collect IDs for batch lookups
  const residentIds = [
    ...new Set(
      activeLogs
        .filter((e) => e.personType === "resident" && e.personId !== "unknown")
        .map((e) => e.personId)
    ),
  ];
  const staffIds = [
    ...new Set(
      activeLogs
        .filter((e) => e.personType === "staff" && e.personId !== "unknown")
        .map((e) => e.personId)
    ),
  ];
  const guestPassIds = [
    ...new Set(
      activeLogs
        .filter((e) => e.method === "GUEST_PASS" && e.personId !== "unknown")
        .map((e) => e.personId)
    ),
  ];
  const visitorIds = [
    ...new Set(
      activeLogs
        .filter((e) => e.personType === "visitor" && e.method !== "GUEST_PASS" && e.personId !== "unknown")
        .map((e) => e.personId)
    ),
  ];
  const visitIds = [
    ...new Set(activeLogs.map((e) => e.visitId).filter((id): id is string => !!id)),
  ];

  const [residents, staffList, guestPasses, visitors, visits, matchedVehicles] = await Promise.all([
    residentIds.length
      ? db.resident.findMany({
          where: { id: { in: residentIds } },
          include: { flat: { select: { id: true, flatNumber: true, building: true } } },
        })
      : [],
    staffIds.length
      ? db.staff.findMany({
          where: { id: { in: staffIds } },
          include: {
            registeredBy: {
              include: { flat: { select: { id: true, flatNumber: true, building: true } } },
            },
          },
        })
      : [],
    guestPassIds.length
      ? db.guestPass.findMany({
          where: { id: { in: guestPassIds } },
          include: { flat: { select: { id: true, flatNumber: true, building: true } } },
        })
      : [],
    visitorIds.length
      ? db.visitor.findMany({
          where: { id: { in: visitorIds } },
          include: {
            visits: {
              take: 1,
              orderBy: { createdAt: "desc" },
              include: { flat: { select: { id: true, flatNumber: true, building: true } } },
            },
          },
        })
      : [],
    visitIds.length
      ? db.visit.findMany({
          where: { id: { in: visitIds } },
          include: {
            visitor: { select: { name: true, phone: true } },
            flat: { select: { id: true, flatNumber: true, building: true } },
          },
        })
      : [],
    db.vehicle.findMany({
      include: {
        resident: {
          include: { flat: { select: { id: true, flatNumber: true, building: true } } },
        },
      },
    }),
  ]);

  const residentMap = new Map(residents.map((r) => [r.id, r]));
  const staffMap = new Map(staffList.map((s) => [s.id, s]));
  const guestPassMap = new Map(guestPasses.map((p) => [p.id, p]));
  const visitorMap = new Map(visitors.map((v) => [v.id, v]));
  const visitMap = new Map(visits.map((v) => [v.id, v]));

  const vehicleByPlate = new Map(
    matchedVehicles.map((v) => [v.vehicleNumber.replace(/[^A-Za-z0-9]/g, "").toUpperCase(), v])
  );

  let enriched = activeLogs.map((entry) => {
    let personName = "Unknown Person";
    let personPhone: string | null = null;
    let flatId: string | null = null;
    let flatNumber: string | null = null;
    let building: string | null = null;
    let purpose: string | null = null;
    let staffRole: string | null = null;

    if (entry.personType === "resident") {
      const res = residentMap.get(entry.personId);
      if (res) {
        personName = res.name;
        personPhone = res.phone;
        flatId = res.flat?.id ?? null;
        flatNumber = res.flat?.flatNumber ?? null;
        building = res.flat?.building ?? null;
      }
    } else if (entry.personType === "staff") {
      const staff = staffMap.get(entry.personId);
      if (staff) {
        personName = staff.name;
        personPhone = staff.phone ?? null;
        staffRole = staff.role;
        flatId = staff.registeredBy?.flat?.id ?? null;
        flatNumber = staff.registeredBy?.flat?.flatNumber ?? null;
        building = staff.registeredBy?.flat?.building ?? null;
      }
    } else if (entry.method === "GUEST_PASS") {
      const pass = guestPassMap.get(entry.personId);
      if (pass) {
        personName = pass.guestName;
        personPhone = pass.guestPhone ?? null;
        flatId = pass.flat?.id ?? null;
        flatNumber = pass.flat?.flatNumber ?? null;
        building = pass.flat?.building ?? null;
        purpose = pass.purpose || "Guest Pass OTP";
      } else {
        personName = "Guest Pass Visitor";
        purpose = "Guest Pass OTP";
      }
    } else if (entry.personType === "visitor") {
      const linkedVisit = entry.visitId ? visitMap.get(entry.visitId) : undefined;
      const visitor = visitorMap.get(entry.personId);

      if (linkedVisit) {
        personName = linkedVisit.visitor?.name ?? visitor?.name ?? "Visitor";
        personPhone = linkedVisit.visitor?.phone ?? visitor?.phone ?? null;
        flatId = linkedVisit.flat?.id ?? null;
        flatNumber = linkedVisit.flat?.flatNumber ?? null;
        building = linkedVisit.flat?.building ?? null;
        purpose = linkedVisit.purpose ?? null;
      } else if (visitor) {
        personName = visitor.name;
        personPhone = visitor.phone ?? null;
        flatId = visitor.visits[0]?.flat?.id ?? null;
        flatNumber = visitor.visits[0]?.flat?.flatNumber ?? null;
        building = visitor.visits[0]?.flat?.building ?? null;
        purpose = visitor.visits[0]?.purpose ?? null;
      } else if (entry.vehicleNumber) {
        personName = `Visitor Vehicle (${entry.vehicleNumber})`;
      }
    } else if (entry.personType === "vehicle" || entry.vehicleNumber) {
      const cleanPlate = (entry.vehicleNumber || entry.plateScan?.extractedNumber || "")
        .replace(/[^A-Za-z0-9]/g, "")
        .toUpperCase();
      const veh = vehicleByPlate.get(cleanPlate);
      if (veh) {
        personName = `${veh.resident.name} (${veh.vehicleNumber})`;
        personPhone = veh.resident.phone;
        flatId = veh.resident.flat?.id ?? null;
        flatNumber = veh.resident.flat?.flatNumber ?? null;
        building = veh.resident.flat?.building ?? null;
      } else {
        personName = entry.vehicleNumber ? `Vehicle ${entry.vehicleNumber}` : "Vehicle Entry";
      }
    }

    return {
      ...entry,
      personName,
      personPhone,
      flatId,
      flatNumber,
      building,
      purpose,
      staffRole,
    };
  });

  if (user.role === "resident" && user.flatId) {
    enriched = enriched.filter((e) => e.flatId === user.flatId);
  }

  return NextResponse.json(enriched);
}

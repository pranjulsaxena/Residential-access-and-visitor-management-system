import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";

// GET /api/entries — entry/exit logs with person details and search/filters
export async function GET(req: NextRequest) {
  const { error, user } = await requireAuth("guard", "secretary", "resident");
  if (error) return error;

  const gateId = req.nextUrl.searchParams.get("gateId");
  const date = req.nextUrl.searchParams.get("date"); // YYYY-MM-DD
  const personType = req.nextUrl.searchParams.get("personType"); // resident | staff | visitor | vehicle
  const status = req.nextUrl.searchParams.get("status"); // inside | exited
  const search = req.nextUrl.searchParams.get("search")?.toLowerCase().trim();
  const limit = parseInt(req.nextUrl.searchParams.get("limit") || "100");

  let dateFilter: { gte: Date; lt: Date } | undefined;
  if (date) {
    const start = new Date(date);
    const end = new Date(date);
    end.setDate(end.getDate() + 1);
    dateFilter = { gte: start, lt: end };
  }

  const entries = await db.entryLog.findMany({
    where: {
      ...(gateId ? { gateId } : user!.role === "guard" ? { gateId: user!.gateId } : {}),
      ...(dateFilter ? { entryTime: dateFilter } : {}),
      ...(personType && personType !== "all" ? { personType } : {}),
      ...(status === "inside" ? { exitTime: null } : status === "exited" ? { exitTime: { not: null } } : {}),
    },
    include: {
      gate: { select: { name: true, location: true } },
      guard: { select: { name: true } },
      plateScan: { select: { extractedNumber: true, matchedVehicleId: true } },
    },
    orderBy: { entryTime: "desc" },
    take: limit,
  });

  // Extract unique IDs per category to enrich entries with real names & flats
  const residentIds = [
    ...new Set(
      entries.filter((e) => e.personType === "resident" && e.personId !== "unknown").map((e) => e.personId)
    ),
  ];
  const staffIds = [
    ...new Set(
      entries.filter((e) => e.personType === "staff" && e.personId !== "unknown").map((e) => e.personId)
    ),
  ];
  const guestPassIds = [
    ...new Set(
      entries.filter((e) => e.method === "GUEST_PASS" && e.personId !== "unknown").map((e) => e.personId)
    ),
  ];
  const visitorIds = [
    ...new Set(
      entries
        .filter((e) => e.personType === "visitor" && e.method !== "GUEST_PASS" && e.personId !== "unknown")
        .map((e) => e.personId)
    ),
  ];
  const visitIds = [
    ...new Set(entries.map((e) => e.visitId).filter((id): id is string => !!id)),
  ];

  const [residents, staffList, guestPasses, visitors, visits] = await Promise.all([
    residentIds.length
      ? db.resident.findMany({
          where: { id: { in: residentIds } },
          include: { flat: { select: { flatNumber: true, building: true } } },
        })
      : [],
    staffIds.length
      ? db.staff.findMany({
          where: { id: { in: staffIds } },
          include: { registeredBy: { include: { flat: { select: { flatNumber: true, building: true } } } } },
        })
      : [],
    guestPassIds.length
      ? db.guestPass.findMany({
          where: { id: { in: guestPassIds } },
          include: { flat: { select: { flatNumber: true, building: true } } },
        })
      : [],
    visitorIds.length
      ? db.visitor.findMany({
          where: { id: { in: visitorIds } },
          include: {
            visits: {
              take: 1,
              orderBy: { createdAt: "desc" },
              include: { flat: { select: { flatNumber: true, building: true } } },
            },
          },
        })
      : [],
    visitIds.length
      ? db.visit.findMany({
          where: { id: { in: visitIds } },
          include: {
            visitor: { select: { name: true, phone: true } },
            flat: { select: { flatNumber: true, building: true } },
          },
        })
      : [],
  ]);

  const residentMap = new Map(residents.map((r) => [r.id, r]));
  const staffMap = new Map(staffList.map((s) => [s.id, s]));
  const guestPassMap = new Map(guestPasses.map((p) => [p.id, p]));
  const visitorMap = new Map(visitors.map((v) => [v.id, v]));
  const visitMap = new Map(visits.map((v) => [v.id, v]));

  // Enrich entries with resolved person details
  let enrichedEntries = entries.map((entry) => {
    let personName = "Unknown Person";
    let personPhone: string | null = null;
    let flatNumber: string | null = null;
    let building: string | null = null;

    if (entry.personType === "resident") {
      const res = residentMap.get(entry.personId);
      if (res) {
        personName = res.name;
        personPhone = res.phone;
        flatNumber = res.flat?.flatNumber || null;
        building = res.flat?.building || null;
      }
    } else if (entry.personType === "staff") {
      const staff = staffMap.get(entry.personId);
      if (staff) {
        personName = staff.name;
        personPhone = staff.phone || null;
        flatNumber = staff.registeredBy?.flat?.flatNumber || null;
        building = staff.registeredBy?.flat?.building || null;
      }
    } else if (entry.method === "GUEST_PASS") {
      const pass = guestPassMap.get(entry.personId);
      if (pass) {
        personName = `${pass.guestName} (Guest Pass)`;
        personPhone = pass.guestPhone || null;
        flatNumber = pass.flat?.flatNumber || null;
        building = pass.flat?.building || null;
      } else {
        personName = "Guest Pass Visitor";
      }
    } else if (entry.personType === "visitor") {
      const linkedVisit = entry.visitId ? visitMap.get(entry.visitId) : undefined;
      const visitor = visitorMap.get(entry.personId);
      if (linkedVisit) {
        personName = linkedVisit.visitor?.name || visitor?.name || "Visitor";
        personPhone = linkedVisit.visitor?.phone || visitor?.phone || null;
        flatNumber = linkedVisit.flat?.flatNumber || null;
        building = linkedVisit.flat?.building || null;
      } else if (visitor) {
        personName = visitor.name;
        personPhone = visitor.phone || null;
        flatNumber = visitor.visits[0]?.flat?.flatNumber || null;
        building = visitor.visits[0]?.flat?.building || null;
      } else if (entry.vehicleNumber) {
        personName = `Visitor Vehicle (${entry.vehicleNumber})`;
      }
    } else if (entry.vehicleNumber) {
      personName = `Vehicle ${entry.vehicleNumber}`;
    }

    return {
      ...entry,
      personName,
      personPhone,
      flatNumber,
      building,
    };
  });

  // Apply search query across person name, phone, flat, vehicle, gate
  if (search) {
    enrichedEntries = enrichedEntries.filter(
      (item) =>
        item.personName.toLowerCase().includes(search) ||
        (item.personPhone && item.personPhone.includes(search)) ||
        (item.flatNumber && item.flatNumber.toLowerCase().includes(search)) ||
        (item.vehicleNumber && item.vehicleNumber.toLowerCase().includes(search)) ||
        (item.gate?.name && item.gate.name.toLowerCase().includes(search)) ||
        (item.plateScan?.extractedNumber && item.plateScan.extractedNumber.toLowerCase().includes(search))
    );
  }

  return NextResponse.json(enrichedEntries);
}

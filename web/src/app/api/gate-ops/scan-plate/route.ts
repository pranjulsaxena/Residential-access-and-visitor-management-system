import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { callAI } from "@/lib/ai-client";
import { writeFile, mkdir } from "fs/promises";
import path from "path";

/**
 * POST /api/gate-ops/scan-plate
 * Guard photographs a vehicle plate or enters plate number → AI reads it → check DB for owner
 */
export async function POST(req: NextRequest) {
  const { error } = await requireAuth("guard");
  if (error) return error;

  const formData = await req.formData();
  const file = formData.get("photo") as File | null;
  const manualPlate = formData.get("manualPlate") as string | null;

  let plateResult: { plate_number?: string; confidence?: number; normalized?: string } = {};
  let plateImageUrl = "";

  if (file && file.size > 0) {
    // Save plate photo
    const dateStr = new Date().toISOString().split("T")[0];
    const uploadDir = path.join(process.cwd(), "..", "uploads", "plates", dateStr);
    await mkdir(uploadDir, { recursive: true });

    const filename = `${Date.now()}_plate.jpg`;
    const filepath = path.join(uploadDir, filename);
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(filepath, buffer);
    plateImageUrl = `/uploads/plates/${dateStr}/${filename}`;

    // Call AI plate/read
    const aiForm = new FormData();
    aiForm.append("file", new Blob([new Uint8Array(buffer)], { type: file.type || "image/jpeg" }), filename);

    try {
      plateResult = await callAI("/plate/read", aiForm);
    } catch (err) {
      return NextResponse.json(
        { error: `AI service error: ${(err as Error).message}`, plateImageUrl },
        { status: 502 }
      );
    }
  } else if (manualPlate && manualPlate.trim()) {
    const trimmed = manualPlate.trim();
    plateResult = {
      plate_number: trimmed,
      normalized: trimmed.replace(/[^A-Za-z0-9]/g, "").toUpperCase(),
      confidence: 1.0,
    };
  } else {
    return NextResponse.json({ error: "No plate photo or plate number provided" }, { status: 400 });
  }

  const rawPlate = plateResult.plate_number;
  if (!rawPlate) {
    return NextResponse.json({
      matched: false,
      plate_number: null,
      message: "Could not read plate number",
      plateImageUrl,
    });
  }

  const cleanNumber = (plateResult.normalized || rawPlate).replace(/[^A-Za-z0-9]/g, "").toUpperCase();

  // Look up plate in Vehicle table (match normalized or raw plate)
  const vehicles = await db.vehicle.findMany({
    include: {
      resident: {
        select: { id: true, name: true, flat: { select: { flatNumber: true, building: true } } },
      },
    },
  });

  const vehicle = vehicles.find((v) => {
    const vClean = v.vehicleNumber.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    return vClean === cleanNumber || v.vehicleNumber.toUpperCase() === rawPlate.toUpperCase();
  }) || null;

  return NextResponse.json({
    matched: !!vehicle,
    plate_number: plateResult.plate_number,
    normalized: cleanNumber,
    confidence: plateResult.confidence ?? 1.0,
    plateImageUrl,
    vehicle: vehicle
      ? {
          id: vehicle.id,
          vehicleNumber: vehicle.vehicleNumber,
          type: vehicle.vehicleType,
          make: vehicle.make,
          residentId: vehicle.residentId,
          owner: {
            name: vehicle.resident.name,
            flatNumber: vehicle.resident.flat.flatNumber,
            building: vehicle.resident.flat.building,
          },
        }
      : null,
  });
}

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";
import { callAI } from "@/lib/ai-client";
import { writeFile, mkdir } from "fs/promises";
import path from "path";

/**
 * POST /api/gate-ops/scan-id
 * Guard photographs a visitor's ID → AI extracts data + checks format & prior ID reuse
 * Body: multipart form with `photo` file
 */
export async function POST(req: NextRequest) {
  const { error } = await requireAuth("guard");
  if (error) return error;

  const formData = await req.formData();
  const file = formData.get("photo") as File | null;
  if (!file) return NextResponse.json({ error: "No ID photo provided" }, { status: 400 });

  // Save ID photo
  const dateStr = new Date().toISOString().split("T")[0];
  const uploadDir = path.join(process.cwd(), "..", "uploads", "id-scans", dateStr);
  await mkdir(uploadDir, { recursive: true });

  const filename = `${Date.now()}_id.jpg`;
  const filepath = path.join(uploadDir, filename);
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(filepath, buffer);
  const rawImageUrl = `/uploads/id-scans/${dateStr}/${filename}`;

  // Call AI id/extract
  const aiForm = new FormData();
  aiForm.append("file", new Blob([new Uint8Array(buffer)], { type: file.type || "image/jpeg" }), filename);

  try {
    const result = await callAI("/id/extract", aiForm);
    const extractedName = (result.extracted_data?.name ?? null) as string | null;
    const idNumber = (result.id_number ?? result.extracted_data?.id_number ?? null) as string | null;

    // Check if the same ID number was previously used by another visitor
    let previousUsage: {
      count: number;
      priorNames: string[];
      suspicious: boolean;
    } | null = null;

    if (idNumber && idNumber.trim().length >= 4) {
      const normalizedId = idNumber.replace(/[\s-]/g, "").toUpperCase();
      const priorDocs = await db.idDocument.findMany({
        where: { idNumber: { not: null } },
        include: { visitor: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      const matchingDocs = priorDocs.filter(
        (d) => (d.idNumber || "").replace(/[\s-]/g, "").toUpperCase() === normalizedId
      );

      if (matchingDocs.length > 0) {
        const priorNames = [
          ...new Set(matchingDocs.map((d) => d.visitor?.name).filter((n): n is string => !!n)),
        ];
        const currentLower = extractedName?.trim().toLowerCase();
        const suspicious =
          !!currentLower &&
          priorNames.some((prior) => prior.trim().toLowerCase() !== currentLower);

        previousUsage = {
          count: matchingDocs.length,
          priorNames,
          suspicious,
        };
      }
    }

    return NextResponse.json({
      ...result,
      name: extractedName,
      id_number: idNumber,
      format_valid: result.format_valid ?? null,
      previous_usage: previousUsage,
      rawImageUrl,
    });
  } catch (err) {
    return NextResponse.json(
      { error: `AI service error: ${(err as Error).message}`, rawImageUrl },
      { status: 502 }
    );
  }
}

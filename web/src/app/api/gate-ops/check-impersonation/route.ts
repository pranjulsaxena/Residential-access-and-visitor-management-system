import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-utils";
import { callAI } from "@/lib/ai-client";
import { writeFile, readFile, mkdir } from "fs/promises";
import path from "path";

/**
 * POST /api/gate-ops/check-impersonation
 * Compare visitor's live face with their ID photo to detect impersonation.
 *
 * Accepts either:
 * 1. Multipart form data with `livePhoto` (File) + `idPhoto` (File)
 * 2. JSON or FormData with `livePhotoUrl` (string) + `idPhotoUrl` (string)
 */
export async function POST(req: NextRequest) {
  const { error } = await requireAuth("guard");
  if (error) return error;

  let liveBuffer: Buffer | null = null;
  let idBuffer: Buffer | null = null;
  let livePhotoUrl: string = "";
  let idPhotoUrl: string = "";

  const contentType = req.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const json = await req.json();
    livePhotoUrl = json.livePhotoUrl || "";
    idPhotoUrl = json.idPhotoUrl || "";

    if (!livePhotoUrl || !idPhotoUrl) {
      return NextResponse.json(
        { error: "Both livePhotoUrl and idPhotoUrl are required" },
        { status: 400 }
      );
    }

    try {
      const livePath = path.join(process.cwd(), "..", livePhotoUrl.replace(/^\//, ""));
      const idPath = path.join(process.cwd(), "..", idPhotoUrl.replace(/^\//, ""));
      liveBuffer = await readFile(livePath);
      idBuffer = await readFile(idPath);
    } catch (e) {
      return NextResponse.json(
        { error: `Could not read photo files from disk: ${(e as Error).message}` },
        { status: 400 }
      );
    }
  } else {
    const formData = await req.formData();
    const liveFile = formData.get("livePhoto") as File | null;
    const idFile = formData.get("idPhoto") as File | null;

    // Check if URLs were sent in formData
    const liveUrlField = formData.get("livePhotoUrl") as string | null;
    const idUrlField = formData.get("idPhotoUrl") as string | null;

    if (liveFile && idFile) {
      liveBuffer = Buffer.from(await liveFile.arrayBuffer());
      idBuffer = Buffer.from(await idFile.arrayBuffer());

      // Save photos for record
      const dateStr = new Date().toISOString().split("T")[0];
      const uploadDir = path.join(process.cwd(), "..", "uploads", "impersonation", dateStr);
      await mkdir(uploadDir, { recursive: true });

      const ts = Date.now();
      const liveFilename = `${ts}_live.jpg`;
      const idFilename = `${ts}_id.jpg`;

      await Promise.all([
        writeFile(path.join(uploadDir, liveFilename), liveBuffer),
        writeFile(path.join(uploadDir, idFilename), idBuffer),
      ]);

      livePhotoUrl = `/uploads/impersonation/${dateStr}/${liveFilename}`;
      idPhotoUrl = `/uploads/impersonation/${dateStr}/${idFilename}`;
    } else if (liveUrlField && idUrlField) {
      livePhotoUrl = liveUrlField;
      idPhotoUrl = idUrlField;
      const livePath = path.join(process.cwd(), "..", livePhotoUrl.replace(/^\//, ""));
      const idPath = path.join(process.cwd(), "..", idPhotoUrl.replace(/^\//, ""));
      liveBuffer = await readFile(livePath);
      idBuffer = await readFile(idPath);
    } else {
      return NextResponse.json(
        { error: "Both livePhoto and idPhoto (or livePhotoUrl and idPhotoUrl) are required" },
        { status: 400 }
      );
    }
  }

  // Call AI service /face/compare with TWO files
  const aiForm = new FormData();
  aiForm.append("file1", new Blob([new Uint8Array(liveBuffer!)], { type: "image/jpeg" }), "live.jpg");
  aiForm.append("file2", new Blob([new Uint8Array(idBuffer!)], { type: "image/jpeg" }), "id.jpg");

  let aiResult: {
    similarity_score: number;
    result: string;
    threshold_used: number;
  };

  try {
    aiResult = await callAI("/face/compare", aiForm);
  } catch (err) {
    return NextResponse.json(
      { error: `AI service error: ${(err as Error).message}` },
      { status: 502 }
    );
  }

  const similarity = Number(aiResult.similarity_score ?? 0);
  const threshold = Number(aiResult.threshold_used ?? 0.4);
  const match = aiResult.result === "match";

  // Determine risk level:
  // - mismatch => HIGH risk (Impersonation alert)
  // - match and similarity >= 0.65 => LOW risk (Verified)
  // - match but similarity < 0.65 => MEDIUM risk (Borderline match)
  // - no_face_in_image => MEDIUM risk (Unclear image)
  let riskLevel: "LOW" | "MEDIUM" | "HIGH" = "HIGH";
  let message = "";

  if (match) {
    riskLevel = similarity >= 0.65 ? "LOW" : "MEDIUM";
    message =
      riskLevel === "LOW"
        ? `Biometric match confirmed (${(similarity * 100).toFixed(1)}% likeness). Low risk.`
        : `Moderate face match (${(similarity * 100).toFixed(1)}% likeness). Visual check recommended.`;
  } else if (aiResult.result === "no_face_in_image1") {
    riskLevel = "MEDIUM";
    message = "No human face detected in the live webcam capture.";
  } else if (aiResult.result === "no_face_in_image2") {
    riskLevel = "MEDIUM";
    message = "No human face detected on the scanned ID document.";
  } else {
    riskLevel = "HIGH";
    message = `IMPERSONATION ALERT: Live face does not match ID photo (${(similarity * 100).toFixed(1)}% vs threshold ${(threshold * 100).toFixed(0)}%).`;
  }

  return NextResponse.json({
    match,
    similarity,
    threshold,
    result: aiResult.result,
    is_impersonation: !match && aiResult.result === "mismatch",
    risk_level: riskLevel,
    message,
    livePhotoUrl,
    idPhotoUrl,
  });
}

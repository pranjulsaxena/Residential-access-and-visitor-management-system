import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";

/**
 * GET /api/admin/security
 * Secretary-only audit console for biometric impersonation checks,
 * manual guard overrides, ID format validation flags, and after-hours staff escalations.
 */
export async function GET() {
  const { error } = await requireAuth("secretary");
  if (error) return error;

  const [checks, afterHoursEscalations, invalidFormatCount] = await Promise.all([
    db.impersonationCheck.findMany({
      include: {
        idDocument: {
          select: {
            id: true,
            documentType: true,
            idCategory: true,
            idNumber: true,
            formatValid: true,
            rawImageUrl: true,
          },
        },
        visit: {
          select: {
            id: true,
            purpose: true,
            status: true,
            createdAt: true,
            visitor: { select: { name: true, phone: true } },
            flat: { select: { flatNumber: true, building: true } },
            gate: { select: { name: true } },
            guard: { select: { name: true } },
            approval: { select: { status: true, note: true, respondedAt: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    db.visit.findMany({
      where: { visitType: "staff_after_hours" },
      include: {
        visitor: { select: { name: true, phone: true } },
        flat: { select: { flatNumber: true, building: true } },
        gate: { select: { name: true } },
        guard: { select: { name: true } },
        approval: { select: { status: true, note: true, respondedAt: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.idDocument.count({
      where: { formatValid: false },
    }),
  ]);

  const highRiskMismatches = checks.filter(
    (c) => c.result === "fail" || c.result === "mismatch" || c.result === "high_risk"
  ).length;
  const manualOverrides = checks.filter(
    (c) => c.guardDecision === "manual_override_approved"
  ).length;

  return NextResponse.json({
    summary: {
      totalChecks: checks.length,
      highRiskMismatches,
      manualOverrides,
      invalidIdFormats: invalidFormatCount,
      afterHoursCount: afterHoursEscalations.length,
    },
    checks,
    afterHoursEscalations,
  });
}

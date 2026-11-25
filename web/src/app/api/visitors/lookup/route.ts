import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth-utils";

/**
 * GET /api/visitors/lookup?q=<phone_or_name>
 * Lets guards spot returning visitors and pre-fill name/phone.
 */
export async function GET(req: NextRequest) {
  const { error } = await requireAuth("guard", "secretary");
  if (error) return error;

  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  if (q.length < 3) {
    return NextResponse.json([]);
  }

  const visitors = await db.visitor.findMany({
    where: {
      OR: [
        { phone: { contains: q } },
        { name: { contains: q, mode: "insensitive" } },
      ],
    },
    include: {
      _count: { select: { visits: true } },
      visits: {
        take: 1,
        orderBy: { createdAt: "desc" },
        include: {
          flat: { select: { flatNumber: true, building: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  return NextResponse.json(visitors);
}

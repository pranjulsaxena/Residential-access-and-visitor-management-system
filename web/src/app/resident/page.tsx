"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { Bell, Car, Users, Ticket } from "lucide-react";

type ResidentVisit = {
  id: string;
  purpose: string;
  status: string;
  vehicleNumber?: string | null;
  createdAt: string;
  visitor?: { name: string } | null;
  gate?: { name: string } | null;
};

export default function ResidentHome() {
  const { data: session } = useSession();

  const { data: pendingData = [] } = useQuery<unknown[]>({
    queryKey: ["pending-approvals"],
    queryFn: () => fetch("/api/visits/pending").then((r) => r.json()),
    refetchInterval: 5_000,
  });

  const { data: visitsData = [] } = useQuery<ResidentVisit[]>({
    queryKey: ["my-visits"],
    queryFn: () => fetch("/api/visits?limit=10").then((r) => r.json()),
  });

  const { data: vehiclesData = [] } = useQuery<unknown[]>({
    queryKey: ["my-vehicles", session?.user.id],
    queryFn: () => fetch(`/api/vehicles?residentId=${session?.user.id}`).then((r) => r.json()),
    enabled: !!session?.user.id,
  });

  const { data: staffData = [] } = useQuery<unknown[]>({
    queryKey: ["my-staff", session?.user.id],
    queryFn: () => fetch(`/api/staff?registeredById=${session?.user.id}`).then((r) => r.json()),
    enabled: !!session?.user.id,
  });

  const { data: passesData = [] } = useQuery<Array<{ status: string }>>({
    queryKey: ["my-guest-passes"],
    queryFn: () => fetch("/api/guest-passes").then((r) => r.json()),
    enabled: !!session?.user.id,
  });

  const pending = Array.isArray(pendingData) ? pendingData : [];
  const visits = Array.isArray(visitsData) ? visitsData : [];
  const vehicles = Array.isArray(vehiclesData) ? vehiclesData : [];
  const staff = Array.isArray(staffData) ? staffData : [];
  const activePassesCount = Array.isArray(passesData)
    ? passesData.filter((p) => p.status === "active").length
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Welcome, {session?.user.name}</h1>
        <p className="text-sm text-muted-foreground">
          {session?.user.flatNumber ? `Flat ${session.user.flatNumber}` : "Resident Portal"}
        </p>
      </div>

      {/* Pending notification */}
      {pending.length > 0 && (
        <Card className="border-yellow-300 bg-yellow-50">
          <CardContent className="flex items-center gap-3 p-4">
            <Bell className="size-5 text-yellow-600 animate-bounce" />
            <div>
              <p className="font-medium text-sm">
                {pending.length} visitor{pending.length > 1 ? "s" : ""} waiting for your approval!
              </p>
              <Link href="/resident/approvals" className="text-xs text-yellow-700 underline font-medium">
                Review now →
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Link href="/resident/approvals">
          <Card className="hover:border-primary/40 transition-colors">
            <CardContent className="p-4 text-center">
              <Bell className="size-5 mx-auto mb-1 text-yellow-600" />
              <p className="text-xl font-bold">{pending.length}</p>
              <p className="text-xs text-muted-foreground">Pending Approvals</p>
            </CardContent>
          </Card>
        </Link>
        <Link href="/resident/passes">
          <Card className="hover:border-primary/40 transition-colors">
            <CardContent className="p-4 text-center">
              <Ticket className="size-5 mx-auto mb-1 text-emerald-600" />
              <p className="text-xl font-bold">{activePassesCount}</p>
              <p className="text-xs text-muted-foreground">Active Passes</p>
            </CardContent>
          </Card>
        </Link>
        <Link href="/resident/staff">
          <Card className="hover:border-primary/40 transition-colors">
            <CardContent className="p-4 text-center">
              <Users className="size-5 mx-auto mb-1 text-blue-600" />
              <p className="text-xl font-bold">{staff.length}</p>
              <p className="text-xs text-muted-foreground">My Staff</p>
            </CardContent>
          </Card>
        </Link>
        <Link href="/resident/vehicles">
          <Card className="hover:border-primary/40 transition-colors">
            <CardContent className="p-4 text-center">
              <Car className="size-5 mx-auto mb-1 text-green-600" />
              <p className="text-xl font-bold">{vehicles.length}</p>
              <p className="text-xs text-muted-foreground">Vehicles</p>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Recent visits */}
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-sm">Recent Visitor History</CardTitle>
          <Link href="/resident/approvals" className="text-xs text-primary hover:underline">
            View approvals
          </Link>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {visits.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No visitor history yet.</p>
          ) : (
            visits.map((v) => (
              <div key={v.id} className="flex items-center justify-between px-4 py-3 gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium truncate">{v.visitor?.name ?? "—"}</p>
                    {v.vehicleNumber && (
                      <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0">
                        {v.vehicleNumber}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {v.purpose}
                    {v.gate?.name ? ` · ${v.gate.name}` : ""}
                    {" · "}
                    {new Date(v.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                <StatusBadge status={v.status} />
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

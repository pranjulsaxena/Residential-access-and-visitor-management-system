"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { Users, Building, TrendingUp, AlertCircle, Car, ArrowRight } from "lucide-react";

type LiveEntry = {
  id: string;
  personType: string;
  personName: string;
  flatNumber?: string | null;
  building?: string | null;
  vehicleNumber?: string | null;
  method: string;
  entryTime: string;
  gate?: { name: string } | null;
};

export default function AdminOverview() {
  const { data: stats } = useQuery<{
    totalEntriesToday: number;
    currentlyInside: number;
    pendingApprovals: number;
    entryBreakdown?: Record<string, number>;
  }>({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const r = await fetch("/api/dashboard/stats");
      if (!r.ok) throw new Error("Failed to fetch stats");
      return r.json();
    },
    refetchInterval: 15_000,
  });

  const { data: liveData = [] } = useQuery<LiveEntry[]>({
    queryKey: ["dashboard-live"],
    queryFn: async () => {
      const r = await fetch("/api/dashboard/live");
      if (!r.ok) throw new Error("Failed to fetch live occupancy");
      return r.json();
    },
    refetchInterval: 10_000,
  });

  const { data: residentsData = [] } = useQuery<unknown[]>({
    queryKey: ["residents"],
    queryFn: () => fetch("/api/residents").then((r) => r.json()),
  });

  const { data: flatsData = [] } = useQuery<Array<{ id: string; flatNumber: string; building?: string; residents?: unknown[] }>>({
    queryKey: ["flats"],
    queryFn: () => fetch("/api/flats").then((r) => r.json()),
  });

  const liveEntries = Array.isArray(liveData) ? liveData : [];
  const residents = Array.isArray(residentsData) ? residentsData : [];
  const flats = Array.isArray(flatsData) ? flatsData : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Society Overview</h1>
        <p className="text-sm text-muted-foreground">Secretary dashboard — full society visibility</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Entries Today", value: stats?.totalEntriesToday ?? "—", icon: TrendingUp, color: "text-blue-600" },
          { label: "Inside Now", value: stats?.currentlyInside ?? "—", icon: Users, color: "text-green-600" },
          { label: "Pending Approvals", value: stats?.pendingApprovals ?? "—", icon: AlertCircle, color: "text-yellow-600" },
          { label: "Total Residents", value: residents.length || "—", icon: Building, color: "text-purple-600" },
        ].map(({ label, value, icon: Icon, color }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between pb-1 pt-4 px-4">
              <CardTitle className="text-xs text-muted-foreground font-medium">{label}</CardTitle>
              <Icon className={`size-4 ${color}`} />
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <p className="text-2xl font-bold">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Entry breakdown */}
      {stats?.entryBreakdown && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Today&apos;s Entry Types</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-4 text-center">
              {Object.entries(stats.entryBreakdown).map(([type, count]) => (
                <div key={type} className="space-y-1">
                  <p className="text-lg font-semibold">{count}</p>
                  <p className="text-xs text-muted-foreground capitalize">{type}s</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Currently inside */}
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-sm">Currently Inside ({liveEntries.length})</CardTitle>
          <Link
            href="/admin/entries"
            className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
          >
            Full Tracker <ArrowRight className="size-3" />
          </Link>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {liveEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Society is empty right now.</p>
          ) : (
            liveEntries.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between px-4 py-3 gap-4">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium truncate">{entry.personName}</p>
                    {entry.flatNumber && (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                        Flat {entry.flatNumber}
                      </Badge>
                    )}
                    {entry.vehicleNumber && (
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono">
                        <Car className="size-2.5 mr-1" /> {entry.vehicleNumber}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {entry.gate?.name || "Gate"} ·{" "}
                    {new Date(entry.entryTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                    {entry.method ? ` · ${entry.method}` : ""}
                  </p>
                </div>
                <StatusBadge status={entry.personType} />
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Flat occupancy */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Flat Overview ({flats.length} flats)</CardTitle>
        </CardHeader>
        <CardContent className="p-0 divide-y max-h-64 overflow-y-auto">
          {flats.map((flat) => (
            <div key={flat.id} className="flex items-center justify-between px-4 py-2.5">
              <div>
                <span className="text-sm font-medium">Flat {flat.flatNumber}</span>
                {flat.building && <span className="text-xs text-muted-foreground ml-1">({flat.building})</span>}
              </div>
              <span className="text-xs text-muted-foreground">{flat.residents?.length ?? 0} resident(s)</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

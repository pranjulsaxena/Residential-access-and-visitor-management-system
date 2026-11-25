"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import {
  Users,
  Clock,
  AlertCircle,
  TrendingUp,
  Camera,
  FileText,
  Ticket,
  Car,
  LogOut,
  ArrowRight,
  Building,
} from "lucide-react";

type Stats = {
  totalEntriesToday: number;
  currentlyInside: number;
  pendingApprovals: number;
  entryBreakdown: {
    resident: number;
    visitor: number;
    staff: number;
    vehicle?: number;
    unknown: number;
  };
};

type LiveEntry = {
  id: string;
  personType: string;
  personName: string;
  flatNumber?: string | null;
  building?: string | null;
  vehicleNumber?: string | null;
  method: string;
  purpose?: string | null;
  staffRole?: string | null;
  entryTime: string;
  gate?: { name: string } | null;
};

const quickActions = [
  { href: "/guard/identify", label: "Identify Face", icon: Camera, color: "text-blue-600 bg-blue-50 border-blue-200" },
  { href: "/guard/visitor", label: "New Visitor", icon: FileText, color: "text-amber-600 bg-amber-50 border-amber-200" },
  { href: "/guard/pass", label: "Guest Pass OTP", icon: Ticket, color: "text-emerald-600 bg-emerald-50 border-emerald-200" },
  { href: "/guard/plate", label: "Plate Scanner", icon: Car, color: "text-purple-600 bg-purple-50 border-purple-200" },
  { href: "/guard/exit", label: "Log Exit", icon: LogOut, color: "text-rose-600 bg-rose-50 border-rose-200" },
];

export default function GuardDashboard() {
  const { data: stats, isLoading } = useQuery<Stats>({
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

  const liveEntries = Array.isArray(liveData) ? liveData : [];

  const cards = [
    { title: "Entries Today", value: stats?.totalEntriesToday ?? "—", icon: TrendingUp, color: "text-blue-600" },
    { title: "Currently Inside", value: stats?.currentlyInside ?? "—", icon: Users, color: "text-green-600" },
    { title: "Pending Approvals", value: stats?.pendingApprovals ?? "—", icon: AlertCircle, color: "text-yellow-600" },
    {
      title: "Avg Entry/Hour",
      value: stats ? Math.round((stats.totalEntriesToday / Math.max(1, new Date().getHours() + 1)) * 10) / 10 : "—",
      icon: Clock,
      color: "text-purple-600",
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Guard Dashboard</h1>
        <p className="text-sm text-muted-foreground">Real-time gate activity overview & quick operations</p>
      </div>

      {/* Quick Gate Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {quickActions.map(({ href, label, icon: Icon, color }) => (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-2 p-3 rounded-lg border text-xs font-semibold transition-transform hover:scale-[1.01] ${color}`}
          >
            <Icon className="size-4 shrink-0" />
            <span className="truncate">{label}</span>
          </Link>
        ))}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {cards.map(({ title, value, icon: Icon, color }) => (
          <Card key={title}>
            <CardHeader className="flex flex-row items-center justify-between pb-1 pt-4 px-4">
              <CardTitle className="text-xs text-muted-foreground font-medium">{title}</CardTitle>
              <Icon className={`size-4 ${color}`} />
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <p className="text-2xl font-bold">{isLoading ? "…" : value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Breakdown */}
      {stats?.entryBreakdown && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Today&apos;s Breakdown</CardTitle>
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

      {/* Currently Inside */}
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-sm">Currently Inside ({liveEntries.length})</CardTitle>
          <Link
            href="/guard/exit"
            className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
          >
            Manage Exits <ArrowRight className="size-3" />
          </Link>
        </CardHeader>
        <CardContent>
          {liveEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No one is currently inside.</p>
          ) : (
            <div className="divide-y">
              {liveEntries.map((entry) => (
                <div key={entry.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium truncate">{entry.personName}</p>
                      {entry.flatNumber && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1">
                          <Building className="size-2.5" /> Flat {entry.flatNumber}
                        </Badge>
                      )}
                      {entry.vehicleNumber && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono">
                          <Car className="size-2.5 mr-1" /> {entry.vehicleNumber}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {entry.gate?.name || "Gate"} •{" "}
                      {new Date(entry.entryTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                      {entry.method ? ` • ${entry.method}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={entry.personType} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

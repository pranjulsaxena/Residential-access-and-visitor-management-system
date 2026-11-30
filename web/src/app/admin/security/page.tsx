"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  FileWarning,
  Clock,
  RefreshCw,
  UserCheck,
  Building,
} from "lucide-react";

type SecurityCheckItem = {
  id: string;
  livePhotoUrl: string;
  idPhotoUrl: string;
  similarityScore: number;
  result: string;
  guardDecision: string | null;
  previousUsage: { count?: number; priorNames?: string[]; suspicious?: boolean } | null;
  createdAt: string;
  idDocument: {
    id: string;
    documentType: string;
    idCategory: string;
    idNumber: string | null;
    formatValid: boolean | null;
    rawImageUrl: string;
  };
  visit: {
    id: string;
    purpose: string | null;
    status: string;
    createdAt: string;
    visitor: { name: string; phone: string | null } | null;
    flat: { flatNumber: string; building: string | null };
    gate: { name: string };
    guard: { name: string };
    approval: { status: string; note: string | null; respondedAt: string | null } | null;
  };
};

type AfterHoursItem = {
  id: string;
  purpose: string | null;
  status: string;
  createdAt: string;
  visitor: { name: string; phone: string | null } | null;
  flat: { flatNumber: string; building: string | null };
  gate: { name: string };
  guard: { name: string };
  approval: { status: string; note: string | null; respondedAt: string | null } | null;
};

type SecurityAuditResponse = {
  summary: {
    totalChecks: number;
    highRiskMismatches: number;
    manualOverrides: number;
    invalidIdFormats: number;
    afterHoursCount: number;
  };
  checks: SecurityCheckItem[];
  afterHoursEscalations: AfterHoursItem[];
};

export default function AdminSecurityPage() {
  const [tab, setTab] = useState<"all" | "flagged" | "after_hours">("all");

  const { data, isLoading, refetch, isFetching } = useQuery<SecurityAuditResponse>({
    queryKey: ["admin-security-audit"],
    queryFn: async () => {
      const r = await fetch("/api/admin/security");
      if (!r.ok) throw new Error("Failed to load security audit");
      return r.json();
    },
    refetchInterval: 15_000,
  });

  const summary = data?.summary;
  const checks = data?.checks ?? [];
  const afterHours = data?.afterHoursEscalations ?? [];

  const displayedChecks =
    tab === "flagged"
      ? checks.filter(
          (c) =>
            c.result !== "pass" ||
            c.guardDecision === "manual_override_approved" ||
            c.idDocument.formatValid === false ||
            c.previousUsage?.suspicious
        )
      : checks;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldAlert className="size-6 text-red-600" />
            Security &amp; Impersonation Audit
          </h1>
          <p className="text-sm text-muted-foreground">
            Review live-vs-ID biometric checks, guard manual overrides, ID fraud alerts, and after-hours staff escalations.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          className="gap-1.5 h-8 text-xs self-start"
        >
          <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-1 pt-4 px-4 flex flex-row items-center justify-between">
            <CardTitle className="text-xs text-muted-foreground font-medium">Biometric Checks</CardTitle>
            <ShieldCheck className="size-4 text-blue-600" />
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold">{summary?.totalChecks ?? "—"}</p>
          </CardContent>
        </Card>

        <Card className={(summary?.highRiskMismatches ?? 0) > 0 ? "border-red-300 bg-red-50/40" : ""}>
          <CardHeader className="pb-1 pt-4 px-4 flex flex-row items-center justify-between">
            <CardTitle className="text-xs text-muted-foreground font-medium">High-Risk Mismatches</CardTitle>
            <AlertTriangle className="size-4 text-red-600" />
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold text-red-700">{summary?.highRiskMismatches ?? "—"}</p>
          </CardContent>
        </Card>

        <Card className={(summary?.manualOverrides ?? 0) > 0 ? "border-amber-300 bg-amber-50/40" : ""}>
          <CardHeader className="pb-1 pt-4 px-4 flex flex-row items-center justify-between">
            <CardTitle className="text-xs text-muted-foreground font-medium">Guard Overrides</CardTitle>
            <UserCheck className="size-4 text-amber-600" />
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold text-amber-700">{summary?.manualOverrides ?? "—"}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1 pt-4 px-4 flex flex-row items-center justify-between">
            <CardTitle className="text-xs text-muted-foreground font-medium">Invalid ID / Escalations</CardTitle>
            <FileWarning className="size-4 text-purple-600" />
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold">
              {summary ? `${summary.invalidIdFormats} / ${summary.afterHoursCount}` : "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 border-b pb-2 flex-wrap">
        <Button
          variant={tab === "all" ? "default" : "ghost"}
          size="sm"
          className="text-xs"
          onClick={() => setTab("all")}
        >
          All Biometric Checks ({checks.length})
        </Button>
        <Button
          variant={tab === "flagged" ? "default" : "ghost"}
          size="sm"
          className="text-xs"
          onClick={() => setTab("flagged")}
        >
          Flagged &amp; Overrides (
          {
            checks.filter(
              (c) =>
                c.result !== "pass" ||
                c.guardDecision === "manual_override_approved" ||
                c.idDocument.formatValid === false ||
                c.previousUsage?.suspicious
            ).length
          }
          )
        </Button>
        <Button
          variant={tab === "after_hours" ? "default" : "ghost"}
          size="sm"
          className="text-xs"
          onClick={() => setTab("after_hours")}
        >
          After-Hours Staff Escalations ({afterHours.length})
        </Button>
      </div>

      {isLoading && (
        <div className="text-center py-12 text-muted-foreground text-sm">
          <RefreshCw className="size-5 animate-spin mx-auto mb-2" /> Loading security audit logs…
        </div>
      )}

      {/* Biometric Checks List */}
      {!isLoading && tab !== "after_hours" && (
        <div className="space-y-4">
          {displayedChecks.length === 0 ? (
            <Card>
              <CardContent className="text-center py-10 text-muted-foreground text-sm">
                No security events match this filter.
              </CardContent>
            </Card>
          ) : (
            displayedChecks.map((item) => {
              const isPass = item.result === "pass" || item.result === "match";
              const isOverride = item.guardDecision === "manual_override_approved";
              const isSuspiciousReuse = !!item.previousUsage?.suspicious;

              return (
                <Card
                  key={item.id}
                  className={
                    !isPass || isSuspiciousReuse
                      ? "border-red-300 bg-red-50/20"
                      : isOverride
                      ? "border-amber-300 bg-amber-50/20"
                      : "border-border"
                  }
                >
                  <CardContent className="p-4 flex flex-col md:flex-row gap-4 justify-between">
                    {/* Left: Evidence Images */}
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-center">
                        {item.livePhotoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.livePhotoUrl}
                            alt="Live capture"
                            className="size-16 rounded-lg object-cover border"
                          />
                        ) : (
                          <div className="size-16 rounded-lg bg-muted flex items-center justify-center text-[10px] text-muted-foreground">
                            No Live
                          </div>
                        )}
                        <span className="text-[10px] text-muted-foreground block mt-1">Live Face</span>
                      </div>

                      <span className="text-xs font-bold text-muted-foreground">vs</span>

                      <div className="text-center">
                        {item.idPhotoUrl || item.idDocument.rawImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.idPhotoUrl || item.idDocument.rawImageUrl}
                            alt="ID document"
                            className="size-16 rounded-lg object-cover border"
                          />
                        ) : (
                          <div className="size-16 rounded-lg bg-muted flex items-center justify-center text-[10px] text-muted-foreground">
                            No ID
                          </div>
                        )}
                        <span className="text-[10px] text-muted-foreground block mt-1">ID Photo</span>
                      </div>
                    </div>

                    {/* Middle: Visitor & Audit Metadata */}
                    <div className="flex-1 space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm">
                          {item.visit.visitor?.name || "Unknown Visitor"}
                        </p>
                        <Badge
                          variant={isPass ? "secondary" : "destructive"}
                          className={isPass ? "bg-green-100 text-green-800 text-xs" : "text-xs"}
                        >
                          {isPass ? "Biometric Match" : "Impersonation Mismatch"} (
                          {(item.similarityScore * 100).toFixed(1)}%)
                        </Badge>
                        {isOverride && (
                          <Badge variant="outline" className="text-xs bg-amber-100 text-amber-900 border-amber-300">
                            Guard Manual Override
                          </Badge>
                        )}
                        {item.idDocument.formatValid === false && (
                          <Badge variant="destructive" className="text-xs">
                            Invalid ID Format
                          </Badge>
                        )}
                      </div>

                      <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                        <span className="flex items-center gap-1">
                          <Building className="size-3" />
                          Flat {item.visit.flat.flatNumber}
                          {item.visit.flat.building ? ` (${item.visit.flat.building})` : ""}
                        </span>
                        <span>· Gate: {item.visit.gate.name}</span>
                        <span>· Guard: {item.visit.guard.name}</span>
                      </p>

                      <p className="text-xs text-muted-foreground">
                        ID: <span className="uppercase font-medium">{item.idDocument.documentType}</span>
                        {item.idDocument.idNumber ? ` (${item.idDocument.idNumber})` : ""} · Purpose:{" "}
                        {item.visit.purpose || "—"}
                      </p>

                      {isSuspiciousReuse && (
                        <div className="text-xs bg-red-100 text-red-900 border border-red-300 rounded px-2.5 py-1.5 font-medium">
                          🚨 Fraud Warning: This ID number was previously used under different visitor name(s):{" "}
                          {item.previousUsage?.priorNames?.join(", ")}
                        </div>
                      )}
                    </div>

                    {/* Right: Visit Status & Time */}
                    <div className="flex md:flex-col items-end justify-between gap-2 shrink-0">
                      <StatusBadge status={item.visit.status} />
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {new Date(item.createdAt).toLocaleString("en-IN", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* After-Hours Staff Escalations List */}
      {!isLoading && tab === "after_hours" && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Clock className="size-4 text-amber-600" />
              After-Hours Staff Escalations
            </CardTitle>
            <CardDescription className="text-xs">
              Domestic staff arrivals outside permitted working hours that required resident override approval.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 divide-y">
            {afterHours.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                No after-hours staff escalations logged.
              </p>
            ) : (
              afterHours.map((item) => (
                <div key={item.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold">{item.visitor?.name || "Staff Member"}</p>
                    <p className="text-xs text-muted-foreground">
                      Flat {item.flat.flatNumber} · {item.gate.name} · Guard: {item.guard.name}
                    </p>
                    <p className="text-xs text-muted-foreground">{item.purpose}</p>
                    {item.approval?.note && (
                      <p className="text-xs italic text-muted-foreground">
                        Resident Note: &ldquo;{item.approval.note}&rdquo;
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <StatusBadge status={item.status} />
                    <span className="text-[11px] text-muted-foreground font-mono">
                      {new Date(item.createdAt).toLocaleString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

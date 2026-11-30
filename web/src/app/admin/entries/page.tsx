"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { buildCsvContent } from "@/lib/csv";
import {
  Search,
  LogIn,
  LogOut,
  User,
  Car,
  Clock,
  Shield,
  Building,
  RefreshCw,
  Filter,
  CheckCircle2,
  Calendar,
  X,
  Download,
} from "lucide-react";

type EntryLogItem = {
  id: string;
  personType: "resident" | "staff" | "visitor";
  personId: string;
  personName: string;
  personPhone: string | null;
  flatNumber: string | null;
  building: string | null;
  entryTime: string;
  exitTime: string | null;
  method: string;
  confidence: number | null;
  photoUrl: string | null;
  vehicleNumber: string | null;
  gate?: { name: string; location?: string };
  guard?: { name: string };
  plateScan?: { extractedNumber: string };
};

export default function EntriesPage() {
  const queryClient = useQueryClient();

  // Filters State
  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [markingExitId, setMarkingExitId] = useState<string | null>(null);

  // Fetch Entries with active filters
  const { data: entries = [], isLoading, isFetching } = useQuery<EntryLogItem[]>({
    queryKey: ["all-entries", selectedType, selectedStatus, selectedDate, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (selectedType !== "all") params.set("personType", selectedType);
      if (selectedStatus !== "all") params.set("status", selectedStatus);
      if (selectedDate) params.set("date", selectedDate);
      if (search.trim()) params.set("search", search.trim());
      params.set("limit", "150");

      const res = await fetch(`/api/entries?${params.toString()}`);
      return res.json();
    },
    refetchInterval: 10_000, // Auto-refresh every 10s
  });

  // Calculate Metrics
  const currentlyInsideCount = entries.filter((e) => !e.exitTime).length;
  const exitedCount = entries.filter((e) => !!e.exitTime).length;
  const vehiclesCount = entries.filter((e) => !!e.vehicleNumber || !!e.plateScan).length;

  // Format Helper for timestamps
  function formatTimestamp(isoString: string) {
    const d = new Date(isoString);
    return {
      time: d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
      date: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
    };
  }

  // Calculate duration between entry and exit (or current time)
  function getDurationString(entryTime: string, exitTime: string | null) {
    const start = new Date(entryTime).getTime();
    const end = exitTime ? new Date(exitTime).getTime() : Date.now();
    const diffMs = Math.max(0, end - start);

    const diffMins = Math.floor(diffMs / (1000 * 60));
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;

    if (hours === 0) return `${mins}m`;
    return `${hours}h ${mins}m`;
  }

  // Admin action: Manually check out an active person
  async function handleMarkExit(entryLogId: string) {
    if (!confirm("Are you sure you want to record the exit time for this person?")) return;

    setMarkingExitId(entryLogId);
    try {
      const res = await fetch("/api/gate-ops/exit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryLogId }),
      });

      if (res.ok) {
        queryClient.invalidateQueries({ queryKey: ["all-entries"] });
      } else {
        const data = await res.json();
        alert(`Failed to mark exit: ${data.error || "Unknown error"}`);
      }
    } catch (err) {
      alert(`Error recording exit: ${(err as Error).message}`);
    } finally {
      setMarkingExitId(null);
    }
  }

  function resetFilters() {
    setSearch("");
    setSelectedType("all");
    setSelectedStatus("all");
    setSelectedDate("");
  }

  function handleExportCsv() {
    if (!entries.length) return;
    const headers = [
      "Entry ID",
      "Person Name",
      "Category",
      "Phone",
      "Flat",
      "Building",
      "Vehicle Number",
      "Gate",
      "Verified By Guard",
      "Method",
      "Confidence",
      "Entry Time",
      "Exit Time",
      "Status",
      "Duration",
    ];
    const rows = entries.map((e) => [
      e.id,
      e.personName,
      e.personType,
      e.personPhone || "",
      e.flatNumber || "",
      e.building || "",
      e.vehicleNumber || e.plateScan?.extractedNumber || "",
      e.gate?.name || "",
      e.guard?.name || "",
      e.method,
      e.confidence != null ? `${Math.round(e.confidence * 100)}%` : "",
      new Date(e.entryTime).toISOString(),
      e.exitTime ? new Date(e.exitTime).toISOString() : "",
      e.exitTime ? "Exited" : "Inside",
      getDurationString(e.entryTime, e.exitTime),
    ]);

    const csv = buildCsvContent(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateTag = selectedDate || new Date().toISOString().split("T")[0];
    link.href = url;
    link.download = `ravs_entry_logs_${dateTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const hasActiveFilters = search || selectedType !== "all" || selectedStatus !== "all" || selectedDate;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Access &amp; In/Out Tracker</h1>
          <p className="text-sm text-muted-foreground">
            Search visitors, residents, and staff to monitor entry times, exit times, and premises duration.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isFetching && (
            <Badge variant="outline" className="gap-1 text-xs text-muted-foreground animate-pulse">
              <RefreshCw className="size-3 animate-spin" /> Syncing
            </Badge>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={entries.length === 0}
            className="gap-1.5 h-8 text-xs"
          >
            <Download className="size-3.5" /> Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => queryClient.invalidateQueries({ queryKey: ["all-entries"] })}
            className="gap-1.5 h-8 text-xs"
          >
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        </div>
      </div>

      {/* Top Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-emerald-50/50 border-emerald-200">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-emerald-800 uppercase tracking-wide">Currently Inside</p>
              <p className="text-2xl font-bold text-emerald-700 mt-1">{currentlyInsideCount}</p>
            </div>
            <div className="size-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700">
              <LogIn className="size-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total Entries Logged</p>
              <p className="text-2xl font-bold mt-1">{entries.length}</p>
            </div>
            <div className="size-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <Shield className="size-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total Exited</p>
              <p className="text-2xl font-bold mt-1">{exitedCount}</p>
            </div>
            <div className="size-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
              <LogOut className="size-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Vehicles Logged</p>
              <p className="text-2xl font-bold mt-1">{vehiclesCount}</p>
            </div>
            <div className="size-10 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center">
              <Car className="size-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search & Filter Bar */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col md:flex-row gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                placeholder="Search person name, phone, flat (e.g. A-101), vehicle, or gate…"
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            {/* Date Picker */}
            <div className="flex items-center gap-1.5 shrink-0">
              <Calendar className="size-4 text-muted-foreground" />
              <Input
                type="date"
                className="w-40 text-xs"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Filter className="size-3" /> Type:
              </span>
              {[
                { key: "all", label: "All People" },
                { key: "resident", label: "Residents" },
                { key: "visitor", label: "Visitors" },
                { key: "staff", label: "Staff" },
              ].map(({ key, label }) => (
                <Button
                  key={key}
                  variant={selectedType === key ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSelectedType(key)}
                  className="h-7 text-xs px-2.5"
                >
                  {label}
                </Button>
              ))}

              <span className="text-xs text-muted-foreground ml-2">Status:</span>
              {[
                { key: "all", label: "All" },
                { key: "inside", label: "🟢 Inside" },
                { key: "exited", label: "🚪 Exited" },
              ].map(({ key, label }) => (
                <Button
                  key={key}
                  variant={selectedStatus === key ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSelectedStatus(key)}
                  className="h-7 text-xs px-2.5"
                >
                  {label}
                </Button>
              ))}
            </div>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1"
              >
                <X className="size-3" /> Reset Filters
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Main Entries Ledger */}
      <Card>
        <CardHeader className="py-3 px-4 border-b">
          <CardTitle className="text-sm font-semibold flex items-center justify-between">
            <span>Access History Records ({entries.length})</span>
            <span className="text-xs font-normal text-muted-foreground">
              Showing sorted by most recent entry
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {isLoading && (
            <div className="flex items-center justify-center py-12 text-muted-foreground gap-2 text-sm">
              <RefreshCw className="size-4 animate-spin" /> Loading entry & exit records…
            </div>
          )}

          {entries.map((entry) => {
            const entryFormatted = formatTimestamp(entry.entryTime);
            const exitFormatted = entry.exitTime ? formatTimestamp(entry.exitTime) : null;
            const isInside = !entry.exitTime;
            const duration = getDurationString(entry.entryTime, entry.exitTime);

            return (
              <div
                key={entry.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted/10 transition-colors"
              >
                {/* Person Information */}
                <div className="flex items-start gap-3 min-w-64">
                  <div
                    className={`rounded-full p-2.5 mt-0.5 shrink-0 ${
                      entry.personType === "resident"
                        ? "bg-blue-100 text-blue-700"
                        : entry.personType === "staff"
                        ? "bg-purple-100 text-purple-700"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    <User className="size-4" />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold">{entry.personName}</p>
                      <Badge
                        variant="outline"
                        className={`text-xs capitalize ${
                          entry.personType === "resident"
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : entry.personType === "staff"
                            ? "bg-purple-50 text-purple-700 border-purple-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {entry.personType}
                      </Badge>
                      {entry.method && (
                        <span className="text-2xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                          {entry.method === "face"
                            ? `Face AI (${entry.confidence ? Math.round(entry.confidence * 100) : 98}%)`
                            : entry.method}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                      {entry.flatNumber && (
                        <span className="flex items-center gap-1 font-medium text-foreground/80">
                          <Building className="size-3" /> Flat {entry.flatNumber} {entry.building ? `(${entry.building})` : ""}
                        </span>
                      )}
                      {entry.personPhone && <span>· 📞 {entry.personPhone}</span>}
                      {entry.gate?.name && <span>· 🚪 {entry.gate.name}</span>}
                      {entry.guard?.name && <span>· Verified by {entry.guard.name}</span>}
                    </p>

                    {(entry.vehicleNumber || entry.plateScan?.extractedNumber) && (
                      <div className="pt-0.5">
                        <Badge variant="outline" className="font-mono text-xs gap-1 bg-slate-50 text-slate-700">
                          <Car className="size-3" />
                          {entry.vehicleNumber || entry.plateScan?.extractedNumber}
                        </Badge>
                      </div>
                    )}
                  </div>
                </div>

                {/* Timing Blocks: Login Time & Logout Time */}
                <div className="flex flex-wrap items-center gap-6 self-start lg:self-auto border-t lg:border-t-0 pt-2 lg:pt-0">
                  {/* Entry (Login) Time */}
                  <div className="space-y-0.5">
                    <p className="text-2xs font-semibold text-muted-foreground uppercase flex items-center gap-1 text-emerald-700">
                      <LogIn className="size-3" /> Entry Time
                    </p>
                    <p className="text-sm font-medium">{entryFormatted.time}</p>
                    <p className="text-2xs text-muted-foreground">{entryFormatted.date}</p>
                  </div>

                  {/* Exit (Logout) Time */}
                  <div className="space-y-0.5 min-w-28">
                    <p className="text-2xs font-semibold text-muted-foreground uppercase flex items-center gap-1">
                      <LogOut className="size-3" /> Exit Time
                    </p>
                    {exitFormatted ? (
                      <>
                        <p className="text-sm font-medium text-muted-foreground">{exitFormatted.time}</p>
                        <p className="text-2xs text-muted-foreground">{exitFormatted.date}</p>
                      </>
                    ) : (
                      <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-300 text-xs py-0.5">
                        <span className="size-1.5 rounded-full bg-emerald-600 animate-ping mr-1.5" />
                        Inside Now
                      </Badge>
                    )}
                  </div>

                  {/* Duration */}
                  <div className="space-y-0.5 min-w-20">
                    <p className="text-2xs font-semibold text-muted-foreground uppercase flex items-center gap-1">
                      <Clock className="size-3" /> Duration
                    </p>
                    <p className="text-xs font-semibold text-foreground/90">{duration}</p>
                    <p className="text-2xs text-muted-foreground">{isInside ? "so far" : "total stay"}</p>
                  </div>

                  {/* Action: Manual Checkout if currently inside */}
                  {isInside && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={markingExitId === entry.id}
                      onClick={() => handleMarkExit(entry.id)}
                      className="h-8 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
                    >
                      {markingExitId === entry.id ? "Recording…" : "Mark Exit"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}

          {!isLoading && entries.length === 0 && (
            <div className="text-center py-12 space-y-2">
              <User className="size-8 text-muted-foreground/50 mx-auto" />
              <p className="text-sm font-medium">No access entries found</p>
              <p className="text-xs text-muted-foreground">
                {hasActiveFilters ? "Try clearing your search or filter options." : "No gate entries recorded yet."}
              </p>
              {hasActiveFilters && (
                <Button variant="outline" size="sm" onClick={resetFilters} className="text-xs mt-2">
                  Clear Filters
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

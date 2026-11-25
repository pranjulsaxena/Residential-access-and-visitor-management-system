"use client";

import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle,
  RefreshCw,
  LogOut,
  Car,
  User,
  Clock,
  Search,
  Building,
  Phone,
  Shield,
  Users,
  Filter,
} from "lucide-react";

type EnrichedEntryLog = {
  id: string;
  personType: "visitor" | "resident" | "staff" | "vehicle" | "unknown";
  personId: string;
  personName?: string;
  personPhone?: string | null;
  flatNumber?: string | null;
  building?: string | null;
  vehicleNumber?: string | null;
  entryTime: string;
  exitTime: string | null;
  method: string;
  gate: { name: string; location?: string };
  guard?: { name: string };
  plateScan?: { extractedNumber?: string; matchedVehicleId?: string } | null;
};

// Calculate elapsed duration string from entry time
function getDuration(entryTimeStr: string, exitTimeStr?: string | null) {
  const start = new Date(entryTimeStr).getTime();
  const end = exitTimeStr ? new Date(exitTimeStr).getTime() : Date.now();
  const diffMinutes = Math.max(1, Math.round((end - start) / 60000));

  if (diffMinutes < 60) return `${diffMinutes}m`;
  const hours = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;
  return `${hours}h ${mins}m`;
}

export default function ExitPage() {
  const qc = useQueryClient();
  const [exitingId, setExitingId] = useState<string | null>(null);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  // Filters & search
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<"inside" | "recent">("inside");

  // Quick vehicle checkout
  const [quickPlate, setQuickPlate] = useState("");
  const [quickExiting, setQuickExiting] = useState(false);

  // Query: active & recent entries
  const { data: entries = [], isLoading, refetch } = useQuery<EnrichedEntryLog[]>({
    queryKey: ["active-entries"],
    queryFn: () => fetch("/api/entries?limit=100").then((r) => r.json()),
    refetchInterval: 5_000,
  });

  const activeEntries = useMemo(() => entries.filter((e) => !e.exitTime), [entries]);
  const recentExitedEntries = useMemo(
    () => entries.filter((e) => e.exitTime).slice(0, 20),
    [entries]
  );

  // Filtered active entries
  const filteredActive = useMemo(() => {
    return activeEntries.filter((e) => {
      // Type filter
      if (typeFilter === "vehicles" && !e.vehicleNumber) return false;
      if (typeFilter !== "all" && typeFilter !== "vehicles" && e.personType !== typeFilter) return false;

      // Text search
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const nameMatch = e.personName?.toLowerCase().includes(q);
        const phoneMatch = e.personPhone?.includes(q);
        const flatMatch = e.flatNumber?.toLowerCase().includes(q);
        const vehicleMatch = e.vehicleNumber?.toLowerCase().includes(q);
        const gateMatch = e.gate?.name?.toLowerCase().includes(q);
        return nameMatch || phoneMatch || flatMatch || vehicleMatch || gateMatch;
      }

      return true;
    });
  }, [activeEntries, typeFilter, search]);

  // Log exit by entryLogId
  async function logExit(entryLogId: string, personLabel: string) {
    setExitingId(entryLogId);
    setError("");
    setSuccess("");

    try {
      const res = await fetch("/api/gate-ops/exit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryLogId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log exit");

      setSuccess(`Checked out ${personLabel} successfully at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`);
      qc.invalidateQueries({ queryKey: ["active-entries"] });
      refetch();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setExitingId(null);
    }
  }

  // Quick exit by vehicle plate
  async function handleQuickVehicleExit(e: React.FormEvent) {
    e.preventDefault();
    if (!quickPlate.trim()) return;

    setQuickExiting(true);
    setError("");
    setSuccess("");

    try {
      const res = await fetch("/api/gate-ops/exit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vehicleNumber: quickPlate.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `No active entry found for plate ${quickPlate}`);

      setSuccess(`Vehicle ${quickPlate.toUpperCase()} checked out successfully!`);
      setQuickPlate("");
      qc.invalidateQueries({ queryKey: ["active-entries"] });
      refetch();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setQuickExiting(false);
    }
  }

  // Color badges for person types
  const getBadgeStyle = (type: string) => {
    switch (type) {
      case "visitor":
        return "bg-amber-100 text-amber-800 border-amber-300";
      case "resident":
        return "bg-green-100 text-green-800 border-green-300";
      case "staff":
        return "bg-blue-100 text-blue-800 border-blue-300";
      case "vehicle":
        return "bg-purple-100 text-purple-800 border-purple-300";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <LogOut className="size-5 text-primary" />
            Gate Exit Checkout
          </h1>
          <p className="text-xs text-muted-foreground">
            Track visitors, staff, and vehicles inside the gated premises and log departure.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/40 px-2.5 py-1 rounded-md">
          <RefreshCw className="size-3 animate-spin text-primary" /> Live Sync
        </div>
      </div>

      {/* STATS SUMMARY BAR */}
      <div className="grid grid-cols-4 gap-2">
        <div className="bg-muted/40 border rounded-lg p-2.5 text-center">
          <p className="text-xs text-muted-foreground">Total Inside</p>
          <p className="text-lg font-bold text-foreground">{activeEntries.length}</p>
        </div>
        <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-2.5 text-center">
          <p className="text-xs text-amber-800">Visitors</p>
          <p className="text-lg font-bold text-amber-900">
            {activeEntries.filter((e) => e.personType === "visitor").length}
          </p>
        </div>
        <div className="bg-blue-50/60 border border-blue-200 rounded-lg p-2.5 text-center">
          <p className="text-xs text-blue-800">Staff</p>
          <p className="text-lg font-bold text-blue-900">
            {activeEntries.filter((e) => e.personType === "staff").length}
          </p>
        </div>
        <div className="bg-purple-50/60 border border-purple-200 rounded-lg p-2.5 text-center">
          <p className="text-xs text-purple-800">Vehicles</p>
          <p className="text-lg font-bold text-purple-900">
            {activeEntries.filter((e) => !!e.vehicleNumber).length}
          </p>
        </div>
      </div>

      {/* QUICK VEHICLE EXIT BAR */}
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="p-3">
          <form onSubmit={handleQuickVehicleExit} className="flex gap-2 items-center">
            <Car className="size-4 text-primary shrink-0 ml-1" />
            <Input
              placeholder="Quick Vehicle Plate Exit (e.g. DL 8C AQ 1234)…"
              value={quickPlate}
              onChange={(e) => setQuickPlate(e.target.value.toUpperCase())}
              className="h-8 text-xs font-mono uppercase bg-background"
            />
            <Button
              type="submit"
              size="sm"
              disabled={quickExiting || !quickPlate.trim()}
              className="h-8 text-xs shrink-0"
            >
              {quickExiting ? <RefreshCw className="size-3 animate-spin mr-1" /> : <LogOut className="size-3 mr-1" />}
              Checkout Vehicle
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* SUCCESS / ERROR ALERTS */}
      {error && <p className="text-xs text-destructive text-center bg-destructive/10 p-2 rounded">{error}</p>}
      {success && (
        <div className="flex items-center gap-2 text-green-800 text-xs bg-green-50 border border-green-200 rounded-lg p-2.5">
          <CheckCircle className="size-4 text-green-600 shrink-0" /> {success}
        </div>
      )}

      {/* TABS: INSIDE PREMISES vs RECENT EXITS */}
      <div className="flex justify-between items-center border-b pb-2">
        <div className="flex gap-2">
          <Button
            variant={activeTab === "inside" ? "default" : "ghost"}
            size="sm"
            className="text-xs h-8"
            onClick={() => setActiveTab("inside")}
          >
            Currently Inside
            <Badge variant="secondary" className="ml-1.5 px-1.5 py-0 text-[10px]">
              {activeEntries.length}
            </Badge>
          </Button>
          <Button
            variant={activeTab === "recent" ? "default" : "ghost"}
            size="sm"
            className="text-xs h-8"
            onClick={() => setActiveTab("recent")}
          >
            Recent Exits Today
            <Badge variant="outline" className="ml-1.5 px-1.5 py-0 text-[10px]">
              {recentExitedEntries.length}
            </Badge>
          </Button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* TAB 1: CURRENTLY INSIDE PREMISES */}
      {/* ============================================================== */}
      {activeTab === "inside" && (
        <div className="space-y-3">
          {/* SEARCH & FILTER CONTROLS */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="size-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Filter by name, flat, phone, or vehicle number…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 pl-8 text-xs"
              />
            </div>

            <div className="flex gap-1 overflow-x-auto pb-1 sm:pb-0">
              {["all", "visitor", "resident", "staff", "vehicles"].map((t) => (
                <Button
                  key={t}
                  variant={typeFilter === t ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setTypeFilter(t)}
                  className={`text-xs h-8 capitalize ${typeFilter === t ? "font-bold border" : "text-muted-foreground"}`}
                >
                  {t}
                </Button>
              ))}
            </div>
          </div>

          {/* ACTIVE OCCUPANTS LIST */}
          <Card>
            <CardContent className="p-0 divide-y">
              {isLoading && (
                <div className="text-center py-10 text-muted-foreground">
                  <RefreshCw className="size-5 animate-spin mx-auto mb-2 text-primary" />
                  <p className="text-xs">Loading active entries…</p>
                </div>
              )}

              {!isLoading && filteredActive.length === 0 && (
                <div className="text-center py-12 text-muted-foreground space-y-1">
                  <CheckCircle className="size-8 mx-auto text-green-600/60" />
                  <p className="text-sm font-semibold text-foreground">
                    {search || typeFilter !== "all" ? "No matching entries found" : "No active occupants inside"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {search || typeFilter !== "all"
                      ? "Try adjusting your search query or category filter."
                      : "All visitors, staff, and registered vehicles have completed checkout."}
                  </p>
                </div>
              )}

              {!isLoading &&
                filteredActive.map((entry) => {
                  const personTitle = entry.personName && entry.personName !== "Unknown Person"
                    ? entry.personName
                    : entry.vehicleNumber
                    ? `Vehicle ${entry.vehicleNumber}`
                    : `${entry.personType.toUpperCase()} Check-in`;

                  return (
                    <div key={entry.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-muted/20 transition-colors">
                      <div className="space-y-1 min-w-0">
                        {/* Name and Badges */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-foreground truncate">{personTitle}</p>
                          <Badge variant="outline" className={`text-[10px] capitalize px-1.5 py-0 ${getBadgeStyle(entry.personType)}`}>
                            {entry.personType}
                          </Badge>
                          {entry.flatNumber && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              Flat {entry.flatNumber}
                            </Badge>
                          )}
                          {entry.vehicleNumber && (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono font-semibold flex items-center gap-1">
                              <Car className="size-2.5" /> {entry.vehicleNumber}
                            </Badge>
                          )}
                        </div>

                        {/* Location, Entry Time, and Duration */}
                        <div className="flex items-center gap-3 text-xs text-muted-foreground">
                          <span>Gate: {entry.gate?.name || "Main Gate"}</span>
                          <span>•</span>
                          <span>In: {new Date(entry.entryTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                          <span>•</span>
                          <span className="font-medium text-foreground flex items-center gap-1">
                            <Clock className="size-3 text-amber-600" />
                            Inside: {getDuration(entry.entryTime)}
                          </span>
                        </div>
                      </div>

                      {/* Checkout Button */}
                      <Button
                        size="sm"
                        variant="default"
                        disabled={exitingId === entry.id}
                        onClick={() => logExit(entry.id, personTitle)}
                        className="shrink-0 h-8 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white"
                      >
                        {exitingId === entry.id ? (
                          <RefreshCw className="size-3.5 animate-spin mr-1" />
                        ) : (
                          <LogOut className="size-3.5 mr-1" />
                        )}
                        Log Exit
                      </Button>
                    </div>
                  );
                })}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: RECENT EXITS TODAY */}
      {/* ============================================================== */}
      {activeTab === "recent" && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Recently Exited Persons & Vehicles</CardTitle>
            <CardDescription className="text-xs">
              Audit log of completed departures from premises today
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 divide-y">
            {recentExitedEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">No exits recorded today yet.</p>
            ) : (
              recentExitedEntries.map((item) => (
                <div key={item.id} className="p-3.5 flex items-center justify-between text-xs hover:bg-muted/20">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-foreground text-sm">
                        {item.personName || item.vehicleNumber || item.personType}
                      </p>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {item.personType}
                      </Badge>
                      {item.flatNumber && (
                        <span className="text-muted-foreground">Flat {item.flatNumber}</span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-[11px]">
                      Entry: {new Date(item.entryTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      {" → "}
                      Exit: {item.exitTime ? new Date(item.exitTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
                    </p>
                  </div>

                  <div className="text-right">
                    <Badge variant="secondary" className="text-[11px] font-mono">
                      Stayed {getDuration(item.entryTime, item.exitTime)}
                    </Badge>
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

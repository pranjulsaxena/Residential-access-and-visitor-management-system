"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, RefreshCw, Search, User, Briefcase, Car, ArrowRight } from "lucide-react";

type ResidentItem = {
  id: string;
  name: string;
  phone: string;
  flat?: { flatNumber: string; building?: string | null };
  vehicles?: Array<{ id: string; vehicleNumber: string; vehicleType?: string | null; make?: string | null }>;
};

type StaffItem = {
  id: string;
  name: string;
  role: string;
  phone?: string | null;
  flatAssignments?: Array<{ flat: { flatNumber: string; building?: string | null } }>;
};

type VisitorMatch = {
  id: string;
  name: string;
  phone?: string | null;
  _count?: { visits: number };
};

type VehicleItem = {
  id: string;
  residentId: string;
  vehicleNumber: string;
  vehicleType?: string | null;
  make?: string | null;
  resident: { name: string; flat: { flatNumber: string } };
};

export default function EntryPage() {
  const { data: session } = useSession();
  const [personType, setPersonType] = useState<"visitor" | "resident" | "staff" | "vehicle" | "unknown">("resident");
  const [personId, setPersonId] = useState("unknown");
  const [selectedLabel, setSelectedLabel] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<{ entryLogId: string; label: string; gateName?: string } | null>(null);
  const [error, setError] = useState("");

  const { data: residents = [] } = useQuery<ResidentItem[]>({
    queryKey: ["guard-manual-residents"],
    queryFn: () => fetch("/api/residents").then((r) => r.json()),
    enabled: personType === "resident",
  });

  const { data: staffList = [] } = useQuery<StaffItem[]>({
    queryKey: ["guard-manual-staff"],
    queryFn: () => fetch("/api/staff").then((r) => r.json()),
    enabled: personType === "staff",
  });

  const { data: vehicles = [] } = useQuery<VehicleItem[]>({
    queryKey: ["guard-manual-vehicles"],
    queryFn: () => fetch("/api/vehicles").then((r) => r.json()),
    enabled: personType === "vehicle",
  });

  const { data: visitorMatches = [] } = useQuery<VisitorMatch[]>({
    queryKey: ["guard-manual-visitor-lookup", searchQuery],
    queryFn: () => fetch(`/api/visitors/lookup?q=${encodeURIComponent(searchQuery.trim())}`).then((r) => r.json()),
    enabled: personType === "visitor" && searchQuery.trim().length >= 3,
  });

  const filteredResidents = useMemo(() => {
    const list = Array.isArray(residents) ? residents : [];
    if (!searchQuery.trim()) return list.slice(0, 15);
    const q = searchQuery.toLowerCase();
    return list.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.phone.includes(q) ||
        r.flat?.flatNumber?.toLowerCase().includes(q)
    );
  }, [residents, searchQuery]);

  const filteredStaff = useMemo(() => {
    const list = Array.isArray(staffList) ? staffList : [];
    if (!searchQuery.trim()) return list.slice(0, 15);
    const q = searchQuery.toLowerCase();
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        (s.phone && s.phone.includes(q)) ||
        s.flatAssignments?.some((fa) => fa.flat.flatNumber.toLowerCase().includes(q))
    );
  }, [staffList, searchQuery]);

  const filteredVehicles = useMemo(() => {
    const list = Array.isArray(vehicles) ? vehicles : [];
    if (!searchQuery.trim()) return list.slice(0, 15);
    const q = searchQuery.toLowerCase();
    return list.filter(
      (v) =>
        v.vehicleNumber.toLowerCase().includes(q) ||
        v.resident.name.toLowerCase().includes(q) ||
        v.resident.flat.flatNumber.toLowerCase().includes(q)
    );
  }, [vehicles, searchQuery]);

  function handleTypeChange(nextType: typeof personType) {
    setPersonType(nextType);
    setPersonId("unknown");
    setSelectedLabel("");
    setSearchQuery("");
    setVehicleNumber("");
    setError("");
    setSuccess(null);
  }

  async function handleEntry(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess(null);

    if ((personType === "resident" || personType === "staff") && personId === "unknown") {
      setError(`Please select a ${personType} from the list below.`);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/gate-ops/entry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gateId: session?.user.gateId ?? "",
          guardId: session?.user.id ?? "",
          personType,
          personId,
          method: "manual",
          vehicleNumber: vehicleNumber.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed to log entry");

      setSuccess({
        entryLogId: data.entryLogId,
        label: selectedLabel || (vehicleNumber ? `Vehicle ${vehicleNumber}` : `${personType} entry`),
        gateName: data.entryLog?.gate?.name,
      });
      setPersonId("unknown");
      setSelectedLabel("");
      setSearchQuery("");
      setVehicleNumber("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Manual Entry Log</h1>
        <p className="text-sm text-muted-foreground">
          Select a resident, domestic staff member, or vehicle when logging manual gate entry
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Category &amp; Identity Selection</CardTitle>
          <CardDescription className="text-xs">
            Linked entries automatically resolve flat and owner details in live occupancy logs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleEntry} className="space-y-4">
            <div className="space-y-1">
              <Label>Person Type</Label>
              <select
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                value={personType}
                onChange={(e) => handleTypeChange(e.target.value as typeof personType)}
              >
                <option value="resident">Resident</option>
                <option value="staff">Domestic Staff</option>
                <option value="visitor">Returning Visitor</option>
                <option value="vehicle">Registered Vehicle</option>
                <option value="unknown">Unknown / Unregistered</option>
              </select>
            </div>

            {/* Smart Searchable Selector for Resident / Staff / Visitor / Vehicle */}
            {personType !== "unknown" && (
              <div className="space-y-2">
                <Label className="text-xs">
                  {personType === "resident"
                    ? "Search Resident (Name, Phone, or Flat)"
                    : personType === "staff"
                    ? "Search Domestic Staff (Name, Role, or Flat)"
                    : personType === "vehicle"
                    ? "Search Registered Vehicle (Plate, Owner, or Flat)"
                    : "Search Returning Visitor (Min 3 chars)"}
                </Label>
                <div className="relative">
                  <Search className="size-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                  <Input
                    placeholder="Type to search…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-8 pl-8 text-xs"
                  />
                </div>

                {selectedLabel && (
                  <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-md px-3 py-2 text-xs">
                    <span className="font-semibold text-green-900">Selected: {selectedLabel}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPersonId("unknown");
                        setSelectedLabel("");
                      }}
                      className="text-green-700 underline text-[11px]"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {/* Resident list */}
                {personType === "resident" && !selectedLabel && (
                  <div className="max-h-48 overflow-y-auto divide-y border rounded-md bg-muted/10">
                    {filteredResidents.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-4">No matching residents.</p>
                    ) : (
                      filteredResidents.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setPersonId(r.id);
                            setSelectedLabel(`${r.name} (Flat ${r.flat?.flatNumber || "—"})`);
                            if (r.vehicles?.[0]?.vehicleNumber) {
                              setVehicleNumber(r.vehicles[0].vehicleNumber);
                            }
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-muted/50 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium flex items-center gap-1.5">
                            <User className="size-3.5 text-blue-600" /> {r.name}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            Flat {r.flat?.flatNumber || "—"}
                          </Badge>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Staff list */}
                {personType === "staff" && !selectedLabel && (
                  <div className="max-h-48 overflow-y-auto divide-y border rounded-md bg-muted/10">
                    {filteredStaff.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-4">No matching domestic staff.</p>
                    ) : (
                      filteredStaff.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setPersonId(s.id);
                            const flatsText = s.flatAssignments?.map((fa) => fa.flat.flatNumber).join(", ") || "—";
                            setSelectedLabel(`${s.name} (${s.role} · Flat ${flatsText})`);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-muted/50 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium flex items-center gap-1.5">
                            <Briefcase className="size-3.5 text-violet-600" /> {s.name}
                            <Badge variant="secondary" className="text-[10px] capitalize">{s.role}</Badge>
                          </span>
                          <span className="text-muted-foreground">
                            Flat {s.flatAssignments?.map((fa) => fa.flat.flatNumber).join(", ") || "—"}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Vehicle list */}
                {personType === "vehicle" && !selectedLabel && (
                  <div className="max-h-48 overflow-y-auto divide-y border rounded-md bg-muted/10">
                    {filteredVehicles.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-4">No matching vehicles.</p>
                    ) : (
                      filteredVehicles.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setPersonId(v.residentId);
                            setVehicleNumber(v.vehicleNumber);
                            setSelectedLabel(`${v.vehicleNumber} (${v.resident.name} · Flat ${v.resident.flat.flatNumber})`);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-muted/50 flex items-center justify-between text-xs"
                        >
                          <span className="font-mono font-semibold flex items-center gap-1.5">
                            <Car className="size-3.5 text-purple-600" /> {v.vehicleNumber}
                          </span>
                          <span className="text-muted-foreground">
                            {v.resident.name} · Flat {v.resident.flat.flatNumber}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Returning visitor lookup */}
                {personType === "visitor" && !selectedLabel && (
                  <div className="space-y-2">
                    {Array.isArray(visitorMatches) && visitorMatches.length > 0 && (
                      <div className="max-h-36 overflow-y-auto divide-y border rounded-md bg-muted/10">
                        {visitorMatches.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              setPersonId(v.id);
                              setSelectedLabel(`${v.name}${v.phone ? ` (${v.phone})` : ""}`);
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-muted/50 flex items-center justify-between text-xs"
                          >
                            <span className="font-medium">{v.name}</span>
                            <span className="text-muted-foreground">{v.phone || "No phone"}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground bg-muted/30 rounded px-2.5 py-1.5">
                      <span>New visitor needing resident approval?</span>
                      <Link href="/guard/visitor" className="text-primary font-medium hover:underline flex items-center gap-0.5">
                        New Visitor Flow <ArrowRight className="size-3" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="plate">Vehicle Number (optional)</Label>
              <Input
                id="plate"
                placeholder="e.g. DL 8C AQ 1234"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                className="font-mono uppercase"
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
            {success && (
              <div className="flex items-center gap-2 text-green-800 text-xs bg-green-50 border border-green-200 rounded-lg p-3">
                <CheckCircle className="size-4 text-green-600 shrink-0" />
                <div>
                  <p className="font-semibold">Entry logged for {success.label}</p>
                  <p className="text-green-700 font-mono">
                    Log ID: {success.entryLogId.slice(0, 8)}… {success.gateName ? `· ${success.gateName}` : ""}
                  </p>
                </div>
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                <>
                  <RefreshCw className="size-4 mr-2 animate-spin" /> Logging…
                </>
              ) : (
                "Log Entry"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { formatTimeWindow, normalizeTimeWindow } from "@/lib/staff-policy";
import {
  Briefcase,
  Search,
  Plus,
  Camera,
  ShieldCheck,
  AlertCircle,
  Clock,
  Building,
  X,
  Edit3,
  Trash2,
  RefreshCw,
} from "lucide-react";

type Flat = {
  id: string;
  flatNumber: string;
  building?: string | null;
};

type StaffFlatAssignment = {
  id: string;
  flatId: string;
  flat: Flat;
};

type AdminStaff = {
  id: string;
  name: string;
  role: string;
  phone: string | null;
  clearanceLevel: string;
  allowedTimeWindow?: { start: string; end: string } | null;
  flatAssignments: StaffFlatAssignment[];
  faceProfiles: { id: string; photoUrl?: string; createdAt: string }[];
  registeredBy?: { name: string; flat?: { flatNumber: string } };
};

export default function AdminStaffPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  // Add Staff Form
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("maid");
  const [phone, setPhone] = useState("");
  const [flatId, setFlatId] = useState("");
  const [startTime, setStartTime] = useState("06:00");
  const [endTime, setEndTime] = useState("22:00");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Assign flat selection per staff row
  const [assignSelect, setAssignSelect] = useState<Record<string, string>>({});
  const [assigningId, setAssigningId] = useState<string | null>(null);

  // Face upload
  const faceInputRef = useRef<HTMLInputElement>(null);
  const [selectedForFace, setSelectedForFace] = useState<string | null>(null);
  const [uploadingFaceId, setUploadingFaceId] = useState<string | null>(null);

  // Edit schedule modal
  const [editingStaff, setEditingStaff] = useState<AdminStaff | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("maid");
  const [editPhone, setEditPhone] = useState("");
  const [editClearance, setEditClearance] = useState<"flat" | "building" | "society">("flat");
  const [editStart, setEditStart] = useState("06:00");
  const [editEnd, setEditEnd] = useState("22:00");
  const [savingEdit, setSavingEdit] = useState(false);

  const { data: staff = [], isLoading } = useQuery<AdminStaff[]>({
    queryKey: ["admin-staff"],
    queryFn: () => fetch("/api/staff").then((r) => r.json()),
  });

  const { data: flats = [] } = useQuery<Flat[]>({
    queryKey: ["flats"],
    queryFn: () => fetch("/api/flats").then((r) => r.json()),
  });

  const filtered = (Array.isArray(staff) ? staff : []).filter((s) => {
    if (roleFilter !== "all" && s.role !== roleFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.role.toLowerCase().includes(q) ||
      (s.phone && s.phone.includes(q)) ||
      s.flatAssignments.some((fa) => fa.flat.flatNumber.toLowerCase().includes(q))
    );
  });

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!flatId) {
      setFormError("Please select an initial flat assignment.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          flatId,
          name: name.trim(),
          role,
          phone: phone.trim(),
          allowedTimeWindow: { start: startTime, end: endTime },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed to create staff");
      qc.invalidateQueries({ queryKey: ["admin-staff"] });
      setName("");
      setPhone("");
      setFlatId("");
      setShowAdd(false);
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignFlat(staffId: string) {
    const targetFlatId = assignSelect[staffId];
    if (!targetFlatId) return;
    setAssigningId(staffId);
    try {
      const res = await fetch(`/api/staff/${staffId}/flats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flatId: targetFlatId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to assign flat");
      setAssignSelect((prev) => ({ ...prev, [staffId]: "" }));
      qc.invalidateQueries({ queryKey: ["admin-staff"] });
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setAssigningId(null);
    }
  }

  async function handleUnassignFlat(staffId: string, targetFlatId: string) {
    try {
      const res = await fetch(`/api/staff/${staffId}/flats?flatId=${encodeURIComponent(targetFlatId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Failed to unassign flat");
      }
      qc.invalidateQueries({ queryKey: ["admin-staff"] });
    } catch (err) {
      alert((err as Error).message);
    }
  }

  async function handleFaceUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedForFace) return;
    setUploadingFaceId(selectedForFace);
    try {
      const fd = new FormData();
      fd.append("photo", file);
      const res = await fetch(`/api/staff/${selectedForFace}/face`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Face enrollment failed");
      qc.invalidateQueries({ queryKey: ["admin-staff"] });
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setUploadingFaceId(null);
      setSelectedForFace(null);
      if (faceInputRef.current) faceInputRef.current.value = "";
    }
  }

  function openEdit(s: AdminStaff) {
    const w = normalizeTimeWindow(s.allowedTimeWindow);
    setEditingStaff(s);
    setEditName(s.name);
    setEditRole(s.role);
    setEditPhone(s.phone || "");
    setEditClearance((s.clearanceLevel as "flat" | "building" | "society") || "flat");
    setEditStart(w.start);
    setEditEnd(w.end);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStaff) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/staff/${editingStaff.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          role: editRole,
          phone: editPhone.trim(),
          clearanceLevel: editClearance,
          allowedTimeWindow: { start: editStart, end: editEnd },
        }),
      });
      if (!res.ok) throw new Error("Failed to update staff");
      qc.invalidateQueries({ queryKey: ["admin-staff"] });
      setEditingStaff(null);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(s: AdminStaff) {
    if (!confirm(`Deactivate domestic staff ${s.name}?`)) return;
    try {
      const res = await fetch(`/api/staff/${s.id}`, { method: "DELETE" });
      if (res.ok) qc.invalidateQueries({ queryKey: ["admin-staff"] });
    } catch {}
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <input
        ref={faceInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFaceUpload}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Briefcase className="size-6 text-violet-600" />
            Society Domestic Staff Directory
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage maids, cooks, and drivers across the society, assign multiple flats, and configure gate schedules.
          </p>
        </div>
        <Button onClick={() => setShowAdd(!showAdd)} className="gap-1.5">
          {showAdd ? <X className="size-4" /> : <Plus className="size-4" />}
          {showAdd ? "Cancel" : "Add Staff Member"}
        </Button>
      </div>

      {/* Add Staff Card */}
      {showAdd && (
        <Card className="border-primary/30 shadow-md">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-base">Register Society Staff Member</CardTitle>
            <CardDescription className="text-xs">
              Assign to an initial flat; additional flats can be linked below right after creation.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={handleAddStaff} className="space-y-3">
              {formError && (
                <p className="text-xs text-destructive bg-red-50 border border-red-200 p-2 rounded">
                  {formError}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Full Name *</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Role</Label>
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    <option value="maid">House Maid</option>
                    <option value="cook">Cook / Chef</option>
                    <option value="driver">Driver</option>
                    <option value="nurse">Nurse / Caregiver</option>
                    <option value="cleaner">Cleaner</option>
                    <option value="tutor">Home Tutor</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Phone</Label>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Initial Flat *</Label>
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={flatId}
                    onChange={(e) => setFlatId(e.target.value)}
                    required
                  >
                    <option value="">Select flat…</option>
                    {flats.map((f) => (
                      <option key={f.id} value={f.id}>
                        Flat {f.flatNumber} {f.building ? `(${f.building})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Entry From</Label>
                  <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Entry Until</Label>
                  <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowAdd(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? <RefreshCw className="size-4 animate-spin mr-1.5" /> : null}
                  Create Staff
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Search & Role Filters */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Search by staff name, role, phone, or assigned flat…"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex gap-1 overflow-x-auto">
          {["all", "maid", "cook", "driver", "cleaner", "other"].map((r) => (
            <Button
              key={r}
              variant={roleFilter === r ? "secondary" : "ghost"}
              size="sm"
              className="capitalize text-xs"
              onClick={() => setRoleFilter(r)}
            >
              {r}
            </Button>
          ))}
        </div>
      </div>

      {/* Directory List */}
      <Card>
        <CardHeader className="py-3 px-4 border-b">
          <CardTitle className="text-sm font-semibold">Active Domestic Staff ({filtered.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {isLoading && <p className="text-sm text-muted-foreground text-center py-8">Loading…</p>}

          {filtered.map((s) => {
            const isEnrolled = (s.faceProfiles?.length || 0) > 0;
            const photoUrl = isEnrolled ? s.faceProfiles[0]?.photoUrl : null;
            const assignedIds = new Set(s.flatAssignments.map((fa) => fa.flatId));
            const unassignedFlats = flats.filter((f) => !assignedIds.has(f.id));

            return (
              <div key={s.id} className="p-4 space-y-3 hover:bg-muted/10">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photoUrl}
                        alt={s.name}
                        className="size-12 rounded-full object-cover border-2 border-green-500 shrink-0"
                      />
                    ) : (
                      <div className="size-12 rounded-full bg-slate-100 border flex items-center justify-center font-bold text-sm text-slate-600 shrink-0">
                        {s.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold">{s.name}</p>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {s.role}
                        </Badge>
                        {isEnrolled ? (
                          <Badge variant="secondary" className="text-[10px] bg-green-100 text-green-800 gap-1">
                            <ShieldCheck className="size-3" /> Trust Level 4
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300 gap-1">
                            <AlertCircle className="size-3" /> No Face
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px] gap-1">
                          <Clock className="size-2.5" /> {formatTimeWindow(s.allowedTimeWindow)}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {s.phone || "No phone"} · Scope: <span className="capitalize">{s.clearanceLevel}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs gap-1"
                      disabled={uploadingFaceId === s.id}
                      onClick={() => {
                        setSelectedForFace(s.id);
                        faceInputRef.current?.click();
                      }}
                    >
                      <Camera className="size-3.5" />
                      {uploadingFaceId === s.id ? "Uploading…" : isEnrolled ? "Update Face" : "Enroll Face"}
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => openEdit(s)} title="Edit schedule">
                      <Edit3 className="size-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(s)} title="Deactivate">
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>

                {/* Multi-Flat Assignment Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/30 rounded-lg px-3 py-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1 mr-1">
                      <Building className="size-3" /> Assigned Flats:
                    </span>
                    {s.flatAssignments.length === 0 ? (
                      <span className="text-[11px] text-muted-foreground italic">None</span>
                    ) : (
                      s.flatAssignments.map((fa) => (
                        <Badge key={fa.id} variant="secondary" className="text-[11px] gap-1 pr-1">
                          Flat {fa.flat.flatNumber}
                          <button
                            type="button"
                            onClick={() => handleUnassignFlat(s.id, fa.flatId)}
                            className="ml-0.5 hover:text-destructive rounded-full p-0.5"
                            title="Remove flat assignment"
                          >
                            <X className="size-2.5" />
                          </button>
                        </Badge>
                      ))
                    )}
                  </div>

                  {unassignedFlats.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <select
                        className="h-7 rounded-md border border-input bg-background px-2 text-xs"
                        value={assignSelect[s.id] || ""}
                        onChange={(e) => setAssignSelect((prev) => ({ ...prev, [s.id]: e.target.value }))}
                      >
                        <option value="">+ Add flat…</option>
                        {unassignedFlats.map((f) => (
                          <option key={f.id} value={f.id}>
                            Flat {f.flatNumber} {f.building ? `(${f.building})` : ""}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-7 text-xs px-2.5"
                        disabled={!assignSelect[s.id] || assigningId === s.id}
                        onClick={() => handleAssignFlat(s.id)}
                      >
                        Assign
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {!isLoading && filtered.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-10">No domestic staff found.</p>
          )}
        </CardContent>
      </Card>

      {/* Edit Schedule Modal */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <Card className="w-full max-w-md bg-background shadow-xl">
            <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
              <CardTitle className="text-base">Edit Staff: {editingStaff.name}</CardTitle>
              <Button variant="ghost" size="icon-sm" onClick={() => setEditingStaff(null)}>
                <X className="size-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs">Name *</Label>
                  <Input value={editName} onChange={(e) => setEditName(e.target.value)} required />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Role</Label>
                    <select
                      className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value)}
                    >
                      <option value="maid">House Maid</option>
                      <option value="cook">Cook / Chef</option>
                      <option value="driver">Driver</option>
                      <option value="nurse">Nurse / Caregiver</option>
                      <option value="cleaner">Cleaner</option>
                      <option value="tutor">Home Tutor</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Phone</Label>
                    <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Entry From</Label>
                    <Input type="time" value={editStart} onChange={(e) => setEditStart(e.target.value)} required />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Entry Until</Label>
                    <Input type="time" value={editEnd} onChange={(e) => setEditEnd(e.target.value)} required />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Clearance Scope</Label>
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={editClearance}
                    onChange={(e) => setEditClearance(e.target.value as "flat" | "building" | "society")}
                  >
                    <option value="flat">Flat Only</option>
                    <option value="building">Building</option>
                    <option value="society">Full Society</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingStaff(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={savingEdit}>
                    {savingEdit ? <RefreshCw className="size-4 animate-spin mr-1" /> : null}
                    Save
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { formatTimeWindow, normalizeTimeWindow } from "@/lib/staff-policy";
import {
  Users,
  Plus,
  Trash2,
  RefreshCw,
  Camera,
  ShieldCheck,
  AlertCircle,
  Upload,
  CheckCircle,
  X,
  Clock,
  Edit3,
} from "lucide-react";

type StaffMember = {
  id: string;
  name: string;
  role: string;
  phone: string | null;
  clearanceLevel: string;
  allowedTimeWindow?: { start: string; end: string } | null;
  flatAssignments?: Array<{ id: string; flatId: string; flat: { id: string; flatNumber: string; building?: string } }>;
  faceProfiles: { id: string; createdAt: string; photoUrl?: string }[];
  registeredBy?: { name: string; flat?: { flatNumber: string } };
};

export default function StaffPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();

  // New staff creation state
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("maid");
  const [phone, setPhone] = useState("");
  const [startTime, setStartTime] = useState("06:00");
  const [endTime, setEndTime] = useState("22:00");
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState("");

  // Edit staff modal state
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("maid");
  const [editPhone, setEditPhone] = useState("");
  const [editClearance, setEditClearance] = useState<"flat" | "building" | "society">("flat");
  const [editStartTime, setEditStartTime] = useState("06:00");
  const [editEndTime, setEditEndTime] = useState("22:00");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  // Face enrollment modal state
  const [enrollingStaff, setEnrollingStaff] = useState<StaffMember | null>(null);
  const [enrollMode, setEnrollMode] = useState<"camera" | "upload">("upload");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState("");
  const [enrollSuccess, setEnrollSuccess] = useState("");

  // Webcam references
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Link existing society staff drawer
  const [linkingMode, setLinkingMode] = useState(false);
  const [linkSearch, setLinkSearch] = useState("");
  const [linkingId, setLinkingId] = useState<string | null>(null);

  const { data: staff = [], isLoading } = useQuery<StaffMember[]>({
    queryKey: ["my-staff", session?.user.flatId, session?.user.id],
    queryFn: () => {
      const q = session?.user.flatId
        ? `flatId=${encodeURIComponent(session.user.flatId)}`
        : `registeredById=${encodeURIComponent(session?.user.id || "")}`;
      return fetch(`/api/staff?${q}`).then((r) => r.json());
    },
    enabled: !!session?.user.id,
  });

  const { data: allSocietyStaff = [] } = useQuery<StaffMember[]>({
    queryKey: ["society-staff-directory"],
    queryFn: () => fetch("/api/staff").then((r) => r.json()),
    enabled: linkingMode,
  });

  const myStaffIds = new Set((Array.isArray(staff) ? staff : []).map((s) => s.id));
  const linkableStaff = (Array.isArray(allSocietyStaff) ? allSocietyStaff : []).filter(
    (s) =>
      !myStaffIds.has(s.id) &&
      (!linkSearch.trim() ||
        s.name.toLowerCase().includes(linkSearch.toLowerCase()) ||
        s.role.toLowerCase().includes(linkSearch.toLowerCase()))
  );

  async function linkStaffToMyFlat(staffId: string) {
    setLinkingId(staffId);
    try {
      const res = await fetch(`/api/staff/${staffId}/flats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Failed to link staff");
      }
      qc.invalidateQueries({ queryKey: ["my-staff"] });
      qc.invalidateQueries({ queryKey: ["society-staff-directory"] });
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setLinkingId(null);
    }
  }

  // Start webcam
  const startCamera = useCallback(async () => {
    setEnrollError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setEnrollError("Could not access camera. Please check camera permissions or use file upload.");
    }
  }, []);

  // Stop webcam
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  // Snap photo from webcam
  const snapPhoto = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);

    canvas.toBlob((blob) => {
      if (blob) {
        const file = new File([blob], `staff_${enrollingStaff?.id}_face.jpg`, { type: "image/jpeg" });
        setPhotoFile(file);
        setPhotoPreview(canvas.toDataURL("image/jpeg", 0.9));
        stopCamera();
      }
    }, "image/jpeg", 0.9);
  }, [enrollingStaff, stopCamera]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoFile(file);
      const url = URL.createObjectURL(file);
      setPhotoPreview(url);
      setEnrollError("");
    }
  };

  const openEnrollment = (member: StaffMember) => {
    setEnrollingStaff(member);
    setPhotoFile(null);
    setPhotoPreview(null);
    setEnrollError("");
    setEnrollSuccess("");
    setEnrollMode("upload");
  };

  const closeEnrollment = () => {
    stopCamera();
    setEnrollingStaff(null);
    setPhotoFile(null);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(null);
    setEnrollError("");
    setEnrollSuccess("");
  };

  const openEditModal = (member: StaffMember) => {
    const win = normalizeTimeWindow(member.allowedTimeWindow);
    setEditingStaff(member);
    setEditName(member.name);
    setEditRole(member.role);
    setEditPhone(member.phone || "");
    setEditClearance((member.clearanceLevel as "flat" | "building" | "society") || "flat");
    setEditStartTime(win.start);
    setEditEndTime(win.end);
    setEditError("");
  };

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStaff) return;
    setSavingEdit(true);
    setEditError("");
    try {
      const res = await fetch(`/api/staff/${editingStaff.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          role: editRole,
          phone: editPhone.trim(),
          clearanceLevel: editClearance,
          allowedTimeWindow: { start: editStartTime, end: editEndTime },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed to update staff");
      qc.invalidateQueries({ queryKey: ["my-staff"] });
      setEditingStaff(null);
    } catch (err) {
      setEditError((err as Error).message);
    } finally {
      setSavingEdit(false);
    }
  }

  const handleEnrollFace = async () => {
    if (!enrollingStaff || !photoFile) {
      setEnrollError("Please capture or select a face photo first.");
      return;
    }

    setEnrolling(true);
    setEnrollError("");
    setEnrollSuccess("");

    try {
      const formData = new FormData();
      formData.append("photo", photoFile);

      const res = await fetch(`/api/staff/${enrollingStaff.id}/face`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Face enrollment failed.");
      }

      setEnrollSuccess(
        `Face enrolled successfully! ${enrollingStaff.name} now has Trust Level 4 auto-entry during ${formatTimeWindow(enrollingStaff.allowedTimeWindow)}.`
      );
      qc.invalidateQueries({ queryKey: ["my-staff"] });

      setTimeout(() => {
        closeEnrollment();
      }, 1800);
    } catch (err) {
      setEnrollError((err as Error).message);
    } finally {
      setEnrolling(false);
    }
  };

  // Add new staff member
  async function addStaff(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registeredById: session?.user.id,
          name,
          role,
          phone,
          allowedTimeWindow: { start: startTime, end: endTime },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Failed to register staff");
      qc.invalidateQueries({ queryKey: ["my-staff"] });
      setName("");
      setPhone("");
      setStartTime("06:00");
      setEndTime("22:00");
      setAdding(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function removeStaff(id: string) {
    if (!confirm("Are you sure you want to remove this staff member?")) return;
    setDeleting(id);
    try {
      await fetch(`/api/staff/${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["my-staff"] });
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="max-w-xl mx-auto space-y-5 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Users className="size-5 text-violet-600" />
            Domestic Staff Management
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Register domestic staff, configure working-hour windows, and enroll face biometrics
          </p>
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="outline" onClick={() => setLinkingMode(!linkingMode)}>
            Link Existing
          </Button>
          <Button size="sm" onClick={() => setAdding(!adding)} className="bg-violet-600 hover:bg-violet-700">
            <Plus className="size-4 mr-1" /> Add Staff
          </Button>
        </div>
      </div>

      {/* Link Existing Society Staff */}
      {linkingMode && (
        <Card className="border-blue-200 bg-blue-50/30">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm">Link Existing Society Staff to Your Flat</CardTitle>
              <CardDescription className="text-xs">
                Already enrolled staff serving another flat can be linked without re-enrolling their face.
              </CardDescription>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => setLinkingMode(false)}>
              <X className="size-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder="Search existing maids, cooks, or drivers…"
              value={linkSearch}
              onChange={(e) => setLinkSearch(e.target.value)}
              className="h-8 text-xs bg-background"
            />
            <div className="max-h-48 overflow-y-auto divide-y bg-background rounded border">
              {linkableStaff.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">
                  No additional enrolled society staff available to link.
                </p>
              ) : (
                linkableStaff.map((s) => (
                  <div key={s.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold">{s.name}</span>{" "}
                      <Badge variant="outline" className="text-[10px] capitalize ml-1">
                        {s.role}
                      </Badge>
                      <span className="text-muted-foreground ml-2">
                        {s.faceProfiles?.length ? "✓ Face Enrolled" : "Manual"}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-7 text-xs"
                      disabled={linkingId === s.id}
                      onClick={() => linkStaffToMyFlat(s.id)}
                    >
                      {linkingId === s.id ? "Linking…" : "Link to My Flat"}
                    </Button>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Trust Level 4 Policy Banner */}
      <div className="rounded-lg bg-violet-50/80 border border-violet-200 p-3 text-xs text-violet-900 flex items-start gap-2.5">
        <ShieldCheck className="size-4 text-violet-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Trust Level 4 — Schedule-Enforced Gate Access</p>
          <p className="text-[11px] text-violet-700 mt-0.5">
            Enrolled staff pass automatically during their configured hours. Arrivals outside that schedule trigger a live approval alert to your flat.
          </p>
        </div>
      </div>

      {/* Add Staff Form */}
      {adding && (
        <Card className="border-violet-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Register New Staff Member</CardTitle>
            <CardDescription className="text-xs">
              Configure name, role, phone, and allowed entry hours.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={addStaff} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="sname" className="text-xs">Full Name *</Label>
                <Input
                  id="sname"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Sunita Devi, Ramesh Kumar"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Role</Label>
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    <option value="maid">House Maid</option>
                    <option value="cook">Cook / Chef</option>
                    <option value="driver">Driver</option>
                    <option value="nurse">Nurse / Caregiver</option>
                    <option value="cleaner">Cleaner</option>
                    <option value="tutor">Home Tutor</option>
                    <option value="other">Other Domestic Help</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sphone" className="text-xs">Phone Number</Label>
                  <Input
                    id="sphone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="s-start" className="text-xs">Allowed Entry From</Label>
                  <Input
                    id="s-start"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="s-end" className="text-xs">Allowed Entry Until</Label>
                  <Input
                    id="s-end"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                  />
                </div>
              </div>

              {error && <p className="text-xs text-destructive font-medium">{error}</p>}

              <div className="flex gap-2 justify-end pt-1">
                <Button type="button" variant="outline" size="sm" onClick={() => setAdding(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={loading} className="bg-violet-600 hover:bg-violet-700">
                  {loading ? <><RefreshCw className="size-3.5 mr-1.5 animate-spin" /> Registering…</> : "Register Staff"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Staff List */}
      <Card className="border-slate-200">
        <CardContent className="p-0 divide-y">
          {isLoading ? (
            <div className="text-center py-10 text-muted-foreground text-xs flex items-center justify-center gap-2">
              <RefreshCw className="size-4 animate-spin text-violet-600" /> Loading your domestic staff…
            </div>
          ) : staff.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground space-y-2">
              <Users className="size-10 mx-auto opacity-20" />
              <p className="text-sm font-medium">No domestic staff registered yet.</p>
              <p className="text-xs">Click &ldquo;Add Staff&rdquo; above to register maids, drivers, or cooks.</p>
            </div>
          ) : (
            staff.map((s) => {
              const isEnrolled = s.faceProfiles && s.faceProfiles.length > 0;
              const photoUrl = isEnrolled ? s.faceProfiles[0].photoUrl : null;

              return (
                <div key={s.id} className="p-4 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative">
                      {photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={photoUrl}
                          alt={s.name}
                          className="w-12 h-12 rounded-full object-cover border-2 border-green-500 shadow-sm"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-300 flex items-center justify-center text-slate-500 font-bold text-sm">
                          {s.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      {isEnrolled && (
                        <span className="absolute -bottom-0.5 -right-0.5 bg-green-500 text-white rounded-full p-0.5 border-2 border-white" title="Biometrically Enrolled">
                          <CheckCircle className="size-3" />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-slate-900 truncate">{s.name}</p>
                        <Badge variant="outline" className="text-[10px] capitalize px-1.5 py-0">
                          {s.role}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {s.phone ? s.phone : "No phone number"}
                      </p>

                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        {isEnrolled ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full">
                            <ShieldCheck className="size-3" /> Trust Level 4
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                            <AlertCircle className="size-3" /> Manual Check-in Only
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                          <Clock className="size-3" /> {formatTimeWindow(s.allowedTimeWindow)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant={isEnrolled ? "outline" : "default"}
                      size="sm"
                      onClick={() => openEnrollment(s)}
                      className={`text-xs gap-1 ${!isEnrolled ? "bg-violet-600 hover:bg-violet-700" : ""}`}
                    >
                      <Camera className="size-3.5" />
                      {isEnrolled ? "Face" : "Enroll"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEditModal(s)}
                      title="Edit schedule & details"
                    >
                      <Edit3 className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={deleting === s.id}
                      onClick={() => removeStaff(s.id)}
                      className="text-slate-400 hover:text-destructive"
                      title="Delete staff member"
                    >
                      {deleting === s.id ? <RefreshCw className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Edit Schedule / Details Modal */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <Card className="w-full max-w-md bg-white shadow-xl border-slate-200">
            <CardHeader className="pb-3 flex flex-row items-center justify-between border-b">
              <div>
                <CardTitle className="text-base">Edit Staff Policy: {editingStaff.name}</CardTitle>
                <CardDescription className="text-xs">Customize allowed entry schedule and role details</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditingStaff(null)} className="h-8 w-8 p-0 rounded-full">
                <X className="size-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={saveEdit} className="space-y-3">
                {editError && <p className="text-xs text-destructive">{editError}</p>}

                <div className="space-y-1">
                  <Label className="text-xs">Full Name *</Label>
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
                      <option value="other">Other Domestic Help</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Phone</Label>
                    <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Allowed Entry From</Label>
                    <Input type="time" value={editStartTime} onChange={(e) => setEditStartTime(e.target.value)} required />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Allowed Entry Until</Label>
                    <Input type="time" value={editEndTime} onChange={(e) => setEditEndTime(e.target.value)} required />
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

                <div className="flex gap-2 pt-2 border-t">
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditingStaff(null)} className="flex-1">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={savingEdit} className="flex-1 bg-violet-600 hover:bg-violet-700">
                    {savingEdit ? <RefreshCw className="size-3.5 mr-1.5 animate-spin" /> : null}
                    Save Schedule
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Biometric Face Enrollment Modal */}
      {enrollingStaff && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <Card className="w-full max-w-md bg-white shadow-xl border-slate-200">
            <CardHeader className="pb-3 flex flex-row items-center justify-between border-b">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Camera className="size-5 text-violet-600" />
                  Biometric Face Enrollment
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  Enrolling face for: <strong className="text-slate-800">{enrollingStaff.name}</strong> ({enrollingStaff.role})
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={closeEnrollment} className="h-8 w-8 p-0 rounded-full">
                <X className="size-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="flex rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setEnrollMode("upload");
                  }}
                  className={`flex-1 text-xs py-1.5 font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 ${
                    enrollMode === "upload" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Upload className="size-3.5" /> Upload Photo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEnrollMode("camera");
                    startCamera();
                  }}
                  className={`flex-1 text-xs py-1.5 font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 ${
                    enrollMode === "camera" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Camera className="size-3.5" /> Live Camera
                </button>
              </div>

              {enrollMode === "upload" && (
                <div className="space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleFileChange}
                  />

                  {photoPreview ? (
                    <div className="text-center space-y-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoPreview}
                        alt="Preview"
                        className="w-36 h-36 rounded-full object-cover mx-auto border-4 border-violet-500 shadow-md"
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs"
                      >
                        Choose Different Photo
                      </Button>
                    </div>
                  ) : (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center cursor-pointer hover:border-violet-500 hover:bg-violet-50/20 transition-all space-y-2"
                    >
                      <Upload className="size-8 text-slate-400 mx-auto" />
                      <p className="text-xs font-semibold text-slate-700">Click to upload a clear face photograph</p>
                      <p className="text-[11px] text-muted-foreground">PNG, JPG, or WEBP (Passport style, good lighting)</p>
                    </div>
                  )}
                </div>
              )}

              {enrollMode === "camera" && (
                <div className="space-y-3">
                  <div className="relative bg-black rounded-lg overflow-hidden aspect-video flex items-center justify-center">
                    <video ref={videoRef} className={`w-full h-full object-cover ${cameraActive ? "" : "hidden"}`} muted playsInline />
                    <canvas ref={canvasRef} className="hidden" />

                    {!cameraActive && !photoPreview && (
                      <div className="text-center text-muted-foreground">
                        <Camera className="size-10 mx-auto mb-2 opacity-40 text-white" />
                        <p className="text-xs text-white">Camera offline</p>
                      </div>
                    )}

                    {photoPreview && !cameraActive && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photoPreview} alt="Snapshot" className="w-full h-full object-cover" />
                    )}
                  </div>

                  <div className="flex gap-2">
                    {cameraActive ? (
                      <Button onClick={snapPhoto} className="flex-1 bg-violet-600 hover:bg-violet-700" size="sm">
                        📸 Capture Photo
                      </Button>
                    ) : (
                      <Button onClick={startCamera} variant="outline" className="flex-1" size="sm">
                        <Camera className="size-3.5 mr-1.5" /> Retake Camera Snapshot
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {enrollError && (
                <div className="rounded-md bg-destructive/10 border border-destructive/20 p-2.5 text-xs text-destructive font-medium">
                  {enrollError}
                </div>
              )}

              {enrollSuccess && (
                <div className="rounded-md bg-green-50 border border-green-200 p-2.5 text-xs text-green-800 font-medium flex items-center gap-2">
                  <CheckCircle className="size-4 text-green-600 shrink-0" />
                  {enrollSuccess}
                </div>
              )}

              <div className="flex gap-2 pt-2 border-t">
                <Button variant="outline" size="sm" onClick={closeEnrollment} className="flex-1">
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={!photoFile || enrolling}
                  onClick={handleEnrollFace}
                  className="flex-1 bg-violet-600 hover:bg-violet-700"
                >
                  {enrolling ? (
                    <>
                      <RefreshCw className="size-3.5 mr-1.5 animate-spin" /> Enrolling Biometrics…
                    </>
                  ) : (
                    "Save & Enroll Face"
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

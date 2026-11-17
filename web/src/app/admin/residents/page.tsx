"use client";

import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  User,
  Search,
  Plus,
  Camera,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Upload,
} from "lucide-react";

type Flat = {
  id: string;
  flatNumber: string;
  building?: string;
};

type Resident = {
  id: string;
  name: string;
  phone: string;
  email?: string;
  isPrimary: boolean;
  role: string;
  flat?: { flatNumber: string; building?: string };
  faceProfiles?: { id: string; createdAt: string }[];
};

export default function ResidentsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  // Form State
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [flatId, setFlatId] = useState("");
  const [role, setRole] = useState("resident");
  const [isPrimary, setIsPrimary] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  // Status & Feedback
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");

  // Individual resident face upload
  const [uploadingForId, setUploadingForId] = useState<string | null>(null);
  const rowFileInputRef = useRef<HTMLInputElement>(null);
  const [selectedResidentForFace, setSelectedResidentForFace] = useState<Resident | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch Residents
  const { data: residents = [], isLoading: loadingResidents } = useQuery<Resident[]>({
    queryKey: ["residents"],
    queryFn: () => fetch("/api/residents").then((r) => r.json()),
  });

  // Fetch Flats for dropdown
  const { data: flats = [] } = useQuery<Flat[]>({
    queryKey: ["flats"],
    queryFn: () => fetch("/api/flats").then((r) => r.json()),
  });

  const filtered = residents.filter(
    (r) =>
      r.name?.toLowerCase().includes(search.toLowerCase()) ||
      r.flat?.flatNumber?.toLowerCase().includes(search.toLowerCase()) ||
      r.phone?.includes(search)
  );

  // Handle Photo selection with preview
  function handlePhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoFile(file);
      const url = URL.createObjectURL(file);
      setPhotoPreview(url);
    }
  }

  function clearPhoto() {
    setPhotoFile(null);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  // Submit New Resident + Face Enrollment
  async function handleRegisterResident(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    setFormSuccess("");

    if (!name.trim()) {
      setFormError("Please enter resident name.");
      return;
    }
    if (!phone.trim() || phone.length < 10) {
      setFormError("Please enter a valid 10-digit phone number.");
      return;
    }
    if (!flatId) {
      setFormError("Please select a flat.");
      return;
    }

    setSubmitting(true);

    try {
      // Step 1: Create Resident Record
      const res = await fetch("/api/residents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          flatId,
          role,
          isPrimary,
        }),
      });

      const residentData = await res.json();
      if (!res.ok) {
        throw new Error(residentData.error?.fieldErrors ? JSON.stringify(residentData.error.fieldErrors) : residentData.error || "Failed to create resident");
      }

      const residentId = residentData.id;

      // Step 2: Enroll Face (if photo provided)
      if (photoFile) {
        const formData = new FormData();
        formData.append("photo", photoFile);

        const faceRes = await fetch(`/api/residents/${residentId}/face`, {
          method: "POST",
          body: formData,
        });

        const faceData = await faceRes.json();
        if (!faceRes.ok) {
          throw new Error(`Resident created, but face enrollment failed: ${faceData.error || "AI service error"}`);
        }
      }

      // Success
      setFormSuccess(
        photoFile
          ? `✅ Successfully registered ${name} and enrolled facial recognition vector!`
          : `✅ Successfully registered ${name} (No face photo attached).`
      );

      // Reset form
      setName("");
      setPhone("");
      setEmail("");
      setFlatId("");
      setIsPrimary(false);
      clearPhoto();
      queryClient.invalidateQueries({ queryKey: ["residents"] });

      // Auto close after 2.5s
      setTimeout(() => {
        setShowAddForm(false);
        setFormSuccess("");
      }, 2500);
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  // Enroll Face for an Existing Resident
  async function handleRowFaceUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedResidentForFace) return;

    setUploadingForId(selectedResidentForFace.id);

    try {
      const formData = new FormData();
      formData.append("photo", file);

      const res = await fetch(`/api/residents/${selectedResidentForFace.id}/face`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        alert(`Face enrollment failed: ${data.error || "Unknown error"}`);
      } else {
        queryClient.invalidateQueries({ queryKey: ["residents"] });
      }
    } catch (err) {
      alert(`Error uploading face: ${(err as Error).message}`);
    } finally {
      setUploadingForId(null);
      setSelectedResidentForFace(null);
      if (rowFileInputRef.current) rowFileInputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Hidden file input for row-level face upload */}
      <input
        type="file"
        ref={rowFileInputRef}
        accept="image/*"
        className="hidden"
        onChange={handleRowFaceUpload}
      />

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Resident Management</h1>
          <p className="text-sm text-muted-foreground">
            Manage society residents, flat allocations, and enrolled facial biometric profiles.
          </p>
        </div>

        <Button
          onClick={() => {
            setShowAddForm(!showAddForm);
            setFormError("");
            setFormSuccess("");
          }}
          className="gap-2"
        >
          {showAddForm ? <X className="size-4" /> : <Plus className="size-4" />}
          {showAddForm ? "Cancel" : "Register New Resident"}
        </Button>
      </div>

      {/* Register Resident & Enroll Face Card */}
      {showAddForm && (
        <Card className="border-primary/30 shadow-md">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-lg flex items-center gap-2">
              <User className="size-5 text-primary" />
              Register Resident & Enroll Facial Recognition
            </CardTitle>
            <CardDescription>
              Enter resident details and upload a portrait photograph. The AI will extract a 512-D ArcFace vector for instant gate auto-entry.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={handleRegisterResident} className="space-y-4">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-sm flex items-start gap-2">
                  <AlertCircle className="size-4 mt-0.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {formSuccess && (
                <div className="p-3 bg-green-50 border border-green-200 text-green-700 rounded-md text-sm flex items-start gap-2">
                  <CheckCircle2 className="size-4 mt-0.5 shrink-0" />
                  <span>{formSuccess}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Full Name */}
                <div className="space-y-1.5">
                  <Label htmlFor="res-name">Full Name *</Label>
                  <Input
                    id="res-name"
                    placeholder="e.g. Prof. Rajesh Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>

                {/* Phone */}
                <div className="space-y-1.5">
                  <Label htmlFor="res-phone">Phone Number *</Label>
                  <Input
                    id="res-phone"
                    placeholder="10-digit mobile number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                </div>

                {/* Flat Dropdown */}
                <div className="space-y-1.5">
                  <Label htmlFor="res-flat">Flat Allocation *</Label>
                  <select
                    id="res-flat"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    value={flatId}
                    onChange={(e) => setFlatId(e.target.value)}
                    required
                  >
                    <option value="">Select an allocated flat…</option>
                    {flats.map((f) => (
                      <option key={f.id} value={f.id}>
                        Flat {f.flatNumber} {f.building ? `(${f.building})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Email */}
                <div className="space-y-1.5">
                  <Label htmlFor="res-email">Email Address (Optional)</Label>
                  <Input
                    id="res-email"
                    type="email"
                    placeholder="resident@society.org"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-sm">
                  <input
                    type="checkbox"
                    className="size-4 rounded border-gray-300 text-primary focus:ring-primary"
                    checked={isPrimary}
                    onChange={(e) => setIsPrimary(e.target.checked)}
                  />
                  <span>Primary Resident (Receives Visitor Approvals)</span>
                </label>

                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Role:</span>
                  <select
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    <option value="resident">Resident</option>
                    <option value="secretary">Secretary (Admin Access)</option>
                  </select>
                </div>
              </div>

              {/* Biometric Face Photo Enrollment Box */}
              <div className="border-2 border-dashed rounded-lg p-4 bg-muted/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-sm font-semibold flex items-center gap-2">
                      <Camera className="size-4 text-primary" />
                      Facial Biometrics Enrollment (Recommended)
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Upload a front-facing portrait photograph for the gate facial recognition system.
                    </p>
                  </div>
                  {photoPreview && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={clearPhoto}
                      className="text-xs text-muted-foreground h-7"
                    >
                      <X className="size-3 mr-1" /> Remove Photo
                    </Button>
                  )}
                </div>

                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoSelect}
                />

                {photoPreview ? (
                  <div className="flex items-center gap-4 bg-background p-3 rounded-md border">
                    <img
                      src={photoPreview}
                      alt="Face Preview"
                      className="size-20 rounded-md object-cover border-2 border-primary/40 shadow-sm"
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-green-700 flex items-center gap-1.5">
                        <CheckCircle2 className="size-4" /> Ready for Biometric Extraction
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {photoFile?.name} ({(photoFile?.size ? photoFile.size / 1024 : 0).toFixed(1)} KB)
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-7 text-xs"
                      >
                        Change Photo
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="flex flex-col items-center justify-center p-6 border border-dashed rounded-md bg-background cursor-pointer hover:bg-muted/30 transition-colors"
                  >
                    <Upload className="size-8 text-muted-foreground mb-2" />
                    <p className="text-sm font-medium">Click to select portrait photo</p>
                    <p className="text-xs text-muted-foreground mt-0.5">JPG, PNG, or WebP (Clear frontal view)</p>
                  </div>
                )}
              </div>

              {/* Form Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowAddForm(false)}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting} className="min-w-40">
                  {submitting ? (
                    <>
                      <Loader2 className="size-4 mr-2 animate-spin" />
                      Enrolling Face…
                    </>
                  ) : (
                    "Register & Enroll Face"
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          placeholder="Search by name, flat number, or phone…"
          className="pl-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Residents Ledger Card */}
      <Card>
        <CardHeader className="py-3 px-4 border-b">
          <CardTitle className="text-sm font-semibold flex items-center justify-between">
            <span>Registered Society Residents ({filtered.length})</span>
            <span className="text-xs font-normal text-muted-foreground">
              Total {residents.reduce((acc, r) => acc + (r.faceProfiles?.length || 0), 0)} Enrolled Biometric Vectors
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {loadingResidents && (
            <div className="flex items-center justify-center py-10 text-muted-foreground gap-2 text-sm">
              <Loader2 className="size-4 animate-spin" /> Loading residents…
            </div>
          )}

          {filtered.map((r) => {
            const hasFace = (r.faceProfiles?.length || 0) > 0;
            const isUploading = uploadingForId === r.id;

            return (
              <div key={r.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-muted/10 transition-colors">
                <div className="flex items-center gap-3">
                  <div className={`rounded-full p-2.5 ${hasFace ? "bg-green-100 text-green-700" : "bg-muted text-muted-foreground"}`}>
                    <User className="size-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium">{r.name}</p>
                      {r.isPrimary && (
                        <Badge variant="outline" className="text-xs text-blue-700 bg-blue-50 border-blue-200">
                          Primary
                        </Badge>
                      )}
                      {r.role === "secretary" && (
                        <Badge variant="outline" className="text-xs text-purple-700 bg-purple-50 border-purple-200">
                          Secretary
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Flat {r.flat?.flatNumber || "Unassigned"} {r.flat?.building ? `(${r.flat.building})` : ""} · {r.phone}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-auto">
                  {hasFace ? (
                    <Badge variant="outline" className="text-xs text-emerald-700 bg-emerald-50 border-emerald-300 gap-1.5 py-1">
                      <CheckCircle2 className="size-3 text-emerald-600" />
                      {r.faceProfiles?.length} Vector(s)
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs text-amber-700 bg-amber-50 border-amber-300 gap-1.5 py-1">
                      <AlertCircle className="size-3 text-amber-600" />
                      No Face Enrolled
                    </Badge>
                  )}

                  {/* Quick Enroll / Update Face Button */}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isUploading}
                    onClick={() => {
                      setSelectedResidentForFace(r);
                      rowFileInputRef.current?.click();
                    }}
                    className="h-8 text-xs gap-1.5"
                  >
                    {isUploading ? (
                      <>
                        <Loader2 className="size-3 animate-spin" />
                        Extracting…
                      </>
                    ) : (
                      <>
                        <Camera className="size-3" />
                        {hasFace ? "Add Angle" : "Enroll Face"}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            );
          })}

          {!loadingResidents && filtered.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-10">No residents match your search criteria.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

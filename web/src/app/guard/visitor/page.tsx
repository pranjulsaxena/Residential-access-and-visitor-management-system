"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import {
  Camera,
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  UserCheck,
} from "lucide-react";

type Flat = { id: string; flatNumber: string; building?: string };

type VisitResult = {
  visit: { id: string; status: string };
  visitor: { name: string };
};

type PollStatus = {
  status: "pending" | "approved" | "rejected";
  latestApproval: { notes?: string } | null;
};

type IdResult = {
  success?: boolean;
  message?: string;
  id_type?: string;
  name?: string;
  id_number?: string;
  dob?: string;
  rawImageUrl?: string;
  extracted_data?: {
    name?: string;
    phone?: string;
    id_number?: string;
    id_type?: string;
    has_photo?: boolean;
    [key: string]: unknown;
  };
};

type ImpersonationResult = {
  match: boolean;
  similarity: number;
  threshold: number;
  is_impersonation: boolean;
  risk_level: "LOW" | "MEDIUM" | "HIGH";
  result: string;
  message: string;
  livePhotoUrl?: string;
  idPhotoUrl?: string;
};

export default function NewVisitorPage() {
  const { data: session } = useSession();
  const [step, setStep] = useState<"form" | "waiting" | "done">("form");

  // Form fields
  const [visitorName, setVisitorName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [purpose, setPurpose] = useState("");
  const [flatId, setFlatId] = useState("");

  // Live Face Photo
  const [liveFacePhoto, setLiveFacePhoto] = useState<string | null>(null);
  const [liveFaceFile, setLiveFaceFile] = useState<File | null>(null);
  const liveCameraRef = useRef<HTMLInputElement>(null);

  // ID Scan
  const [idResult, setIdResult] = useState<IdResult | null>(null);
  const [idPhotoFile, setIdPhotoFile] = useState<File | null>(null);
  const [scanLoading, setScanLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Anti-Impersonation Check State
  const [impersonationResult, setImpersonationResult] = useState<ImpersonationResult | null>(null);
  const [checkingImpersonation, setCheckingImpersonation] = useState(false);
  const [guardOverride, setGuardOverride] = useState(false);

  // Visit result + polling
  const [visitResult, setVisitResult] = useState<VisitResult | null>(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");

  // Load any pending visitor face from face identify step on mount
  useEffect(() => {
    try {
      const storedFace = sessionStorage.getItem("pendingVisitorFace");
      if (storedFace) {
        setLiveFacePhoto(storedFace);
        // Convert base64 DataURL to File
        fetch(storedFace)
          .then((res) => res.blob())
          .then((blob) => {
            const file = new File([blob], "live_face.jpg", { type: "image/jpeg" });
            setLiveFaceFile(file);
          })
          .catch(() => {});
      }
    } catch {}
  }, []);

  const { data: flats = [] } = useQuery<Flat[]>({
    queryKey: ["flats"],
    queryFn: () => fetch("/api/flats").then((r) => r.json()),
  });

  // Poll visit status every 3 seconds while waiting
  const { data: pollStatus } = useQuery<PollStatus>({
    queryKey: ["visit-status", visitResult?.visit.id],
    queryFn: () =>
      fetch(`/api/visits/${visitResult!.visit.id}/status`).then((r) => r.json()),
    enabled: step === "waiting" && !!visitResult?.visit.id,
    refetchInterval: 3000,
  });

  // Auto-advance when approved/rejected
  if (step === "waiting" && pollStatus && pollStatus.status !== "pending") {
    setStep("done");
  }

  // Trigger Anti-Impersonation Check
  const runAntiImpersonationCheck = useCallback(
    async (live: File, idFile: File) => {
      setCheckingImpersonation(true);
      setGuardOverride(false);
      try {
        const form = new FormData();
        form.append("livePhoto", live);
        form.append("idPhoto", idFile);

        const res = await fetch("/api/gate-ops/check-impersonation", {
          method: "POST",
          body: form,
        });
        const data = await res.json();
        if (res.ok) {
          setImpersonationResult(data);
        } else {
          console.warn("Anti-impersonation check failed:", data.error);
        }
      } catch (err) {
        console.error("Anti-impersonation error:", err);
      } finally {
        setCheckingImpersonation(false);
      }
    },
    []
  );

  // ID scan via file upload
  const handleIdScan = useCallback(
    async (file: File) => {
      setScanLoading(true);
      setIdPhotoFile(file);
      setImpersonationResult(null);

      const form = new FormData();
      form.append("photo", file);

      try {
        const res = await fetch("/api/gate-ops/scan-id", { method: "POST", body: form });
        const data = await res.json();
        setIdResult(data);

        const extractedName = data.extracted_data?.name || data.name;
        if (extractedName && !visitorName) setVisitorName(extractedName);
        const extractedPhone = data.extracted_data?.phone || data.phone;
        if (extractedPhone && !visitorPhone) setVisitorPhone(extractedPhone);

        // If we already have a live face, auto-trigger impersonation check!
        if (liveFaceFile) {
          runAntiImpersonationCheck(liveFaceFile, file);
        }
      } catch {
        /* silently fail – guard can fill manually */
      } finally {
        setScanLoading(false);
      }
    },
    [visitorName, visitorPhone, liveFaceFile, runAntiImpersonationCheck]
  );

  // Handle live face photo capture/upload
  const handleLivePhoto = (file: File) => {
    setLiveFaceFile(file);
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      setLiveFacePhoto(dataUrl);
      try {
        sessionStorage.setItem("pendingVisitorFace", dataUrl);
      } catch {}
    };
    reader.readAsDataURL(file);

    // If ID card photo is already uploaded, trigger check
    if (idPhotoFile) {
      runAntiImpersonationCheck(file, idPhotoFile);
    }
  };

  async function createVisit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!flatId) {
      setFormError("Please select a flat.");
      return;
    }

    // Block submission if HIGH risk impersonation alert and guard has NOT overridden
    if (impersonationResult?.risk_level === "HIGH" && !guardOverride) {
      setFormError(
        "⚠️ IMPERSONATION ALERT: You cannot proceed until you visually verify physical ID and check the manual override box."
      );
      return;
    }

    setCreating(true);

    try {
      const payload: Record<string, unknown> = {
        flatId,
        gateId: session?.user.gateId ?? "",
        guardId: session?.user.id ?? "",
        visitorName,
        visitorPhone,
        purpose,
        visitType: "visitor",
        visitorIdType: idResult?.id_type,
        visitorIdNumber: idResult?.id_number,
        photoUrl: impersonationResult?.livePhotoUrl || liveFacePhoto || undefined,
      };

      if (idResult && idResult.rawImageUrl) {
        payload.idDocument = {
          documentType: idResult.id_type || "other",
          idCategory: "government",
          extractedData: idResult.extracted_data || {},
          rawImageUrl: idResult.rawImageUrl,
          idNumber: idResult.id_number || undefined,
        };
      }

      if (impersonationResult) {
        payload.impersonationCheck = {
          similarityScore: impersonationResult.similarity,
          result: impersonationResult.match ? "pass" : "fail",
          livePhotoUrl: impersonationResult.livePhotoUrl || "",
          idPhotoUrl: impersonationResult.idPhotoUrl || "",
          guardDecision: guardOverride ? "manual_override_approved" : "auto_verified",
        };
      }

      const res = await fetch("/api/visits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create visit");

      // Clear session storage on success
      try {
        sessionStorage.removeItem("pendingVisitorFace");
      } catch {}

      setVisitResult(data);
      setStep("waiting");
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  // ---- Render: Waiting ----
  if (step === "waiting") {
    return (
      <div className="max-w-md mx-auto space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="size-4 text-yellow-600 animate-pulse" />
              Waiting for Resident Approval
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm">
              Notification sent to the resident of the selected flat. Please ask the visitor to wait.
            </p>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Status</span>
              <StatusBadge status={pollStatus?.status ?? "pending"} />
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <RefreshCw className="size-3 animate-spin" />
              Checking every 3 seconds…
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ---- Render: Done ----
  if (step === "done" && pollStatus) {
    const approved = pollStatus.status === "approved";
    return (
      <div className="max-w-md mx-auto space-y-4">
        <Card className={approved ? "border-green-300" : "border-red-300"}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {approved ? (
                <CheckCircle className="size-5 text-green-600" />
              ) : (
                <XCircle className="size-5 text-red-600" />
              )}
              {approved ? "Entry Approved" : "Entry Rejected"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm">
              <strong>{visitResult?.visitor.name}</strong> has been{" "}
              {approved ? "approved to enter" : "denied entry"}.
            </p>
            {pollStatus.latestApproval?.notes && (
              <p className="text-sm text-muted-foreground">
                Note: {pollStatus.latestApproval.notes}
              </p>
            )}
            <Button
              onClick={() => {
                setStep("form");
                setVisitorName("");
                setVisitorPhone("");
                setPurpose("");
                setFlatId("");
                setIdResult(null);
                setIdPhotoFile(null);
                setLiveFacePhoto(null);
                setLiveFaceFile(null);
                setImpersonationResult(null);
                setGuardOverride(false);
                setVisitResult(null);
              }}
              className="w-full"
            >
              Register Another Visitor
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ---- Render: Main Form ----
  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div>
        <h1 className="text-xl font-semibold">New Visitor</h1>
        <p className="text-sm text-muted-foreground">
          Register visitor, verify biometric ID, and request resident approval
        </p>
      </div>

      {/* 1. Live Face Capture Section */}
      <Card className="border-slate-200">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Camera className="size-4 text-violet-600" /> 1. Live Face Photo
            </span>
            {liveFacePhoto && (
              <Badge variant="outline" className="text-xs bg-green-50 text-green-700 border-green-200">
                ✓ Face Captured
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <input
            ref={liveCameraRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) handleLivePhoto(e.target.files[0]);
            }}
          />

          {liveFacePhoto ? (
            <div className="flex items-center gap-3 bg-muted/40 p-2.5 rounded-lg border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={liveFacePhoto}
                alt="Live Face"
                className="w-14 h-14 rounded-full object-cover border-2 border-violet-500 shadow-sm"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-800">Webcam Capture Ready</p>
                <p className="text-[11px] text-muted-foreground">
                  Used for biometric comparison against physical ID photo
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => liveCameraRef.current?.click()}
                className="text-xs h-7"
              >
                Retake
              </Button>
            </div>
          ) : (
            <div className="text-center py-2 space-y-2">
              <p className="text-xs text-muted-foreground">
                Photograph visitor&apos;s face for biometric anti-impersonation verification
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => liveCameraRef.current?.click()}
                className="w-full"
              >
                <Camera className="size-3 mr-2" /> Photograph Visitor Face
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. ID Document Scan Section */}
      <Card className="border-slate-200">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center justify-between">
            <span className="flex items-center gap-2">
              <ScanLine className="size-4 text-violet-600" /> 2. Physical ID Card
            </span>
            {idResult && (
              <Badge variant="outline" className="text-xs bg-violet-50 text-violet-700 border-violet-200">
                {idResult.id_type ? `Type: ${idResult.id_type}` : "Scanned"}
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) handleIdScan(e.target.files[0]);
            }}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileRef.current?.click()}
            disabled={scanLoading}
            className="w-full"
          >
            {scanLoading ? (
              <>
                <RefreshCw className="size-3 mr-2 animate-spin" /> Scanning & Extracting OCR…
              </>
            ) : (
              <>
                <ScanLine className="size-3 mr-2" /> Photograph & Scan ID Document
              </>
            )}
          </Button>

          {idResult && (
            <div
              className={`text-xs rounded-lg p-3 space-y-1.5 ${
                idResult.success === false
                  ? "bg-destructive/10 border border-destructive/20 text-destructive"
                  : "bg-muted/50 border border-border"
              }`}
            >
              {idResult.success === false ? (
                <p className="font-medium">
                  ⚠️ {idResult.message || "Could not read ID card. Please enter details manually below."}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                  <p>
                    <span className="text-muted-foreground">Type:</span>{" "}
                    <span className="font-medium capitalize">{idResult.id_type ?? "—"}</span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Name:</span>{" "}
                    <span className="font-medium">
                      {idResult.extracted_data?.name ?? idResult.name ?? "—"}
                    </span>
                  </p>
                  <p className="col-span-2">
                    <span className="text-muted-foreground">Number:</span>{" "}
                    <span className="font-mono">
                      {idResult.id_number ?? idResult.extracted_data?.id_number ?? "—"}
                    </span>
                  </p>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Live Biometric Anti-Impersonation Card */}
      {checkingImpersonation && (
        <Card className="border-violet-200 bg-violet-50/50">
          <CardContent className="p-4 flex items-center justify-center gap-3 text-sm text-violet-700">
            <RefreshCw className="size-4 animate-spin text-violet-600" />
            Analyzing facial biometric embeddings (ArcFace RetinaFace)…
          </CardContent>
        </Card>
      )}

      {impersonationResult && !checkingImpersonation && (
        <Card
          className={`shadow-sm border-2 ${
            impersonationResult.risk_level === "HIGH"
              ? "border-red-500 bg-red-50/80"
              : impersonationResult.risk_level === "MEDIUM"
              ? "border-amber-400 bg-amber-50/80"
              : "border-green-500 bg-green-50/80"
          }`}
        >
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                {impersonationResult.risk_level === "HIGH" ? (
                  <>
                    <ShieldAlert className="size-5 text-red-600" />
                    <span className="text-red-700">⚠️ IMPERSONATION ALERT (High Risk)</span>
                  </>
                ) : impersonationResult.risk_level === "MEDIUM" ? (
                  <>
                    <AlertTriangle className="size-5 text-amber-600" />
                    <span className="text-amber-700">⚠️ Biometric Verification: Medium Risk</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="size-5 text-green-600" />
                    <span className="text-green-700">✅ Identity Confirmed (Trust Level 2)</span>
                  </>
                )}
              </CardTitle>
              <Badge
                variant="outline"
                className={`text-xs font-mono font-bold ${
                  impersonationResult.risk_level === "HIGH"
                    ? "bg-red-100 text-red-800 border-red-300"
                    : impersonationResult.risk_level === "MEDIUM"
                    ? "bg-amber-100 text-amber-800 border-amber-300"
                    : "bg-green-100 text-green-800 border-green-300"
                }`}
              >
                Match: {(impersonationResult.similarity * 100).toFixed(1)}%
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 pt-1">
            <p className="text-xs text-slate-700 leading-relaxed font-medium">
              {impersonationResult.message}
            </p>

            {/* Side-by-side thumbnails if available */}
            {liveFacePhoto && (
              <div className="flex items-center justify-center gap-4 py-1">
                <div className="text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={liveFacePhoto}
                    alt="Live Face"
                    className="w-16 h-16 rounded-md object-cover border border-slate-300 shadow-sm mx-auto"
                  />
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">Live Face</span>
                </div>
                <span className="text-xs font-bold text-slate-400">vs</span>
                <div className="text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={impersonationResult.idPhotoUrl || idResult?.rawImageUrl || "/placeholder.png"}
                    alt="ID Document"
                    className="w-16 h-16 rounded-md object-cover border border-slate-300 shadow-sm mx-auto"
                  />
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">ID Photo</span>
                </div>
              </div>
            )}

            {/* Guard Manual Override Checkbox for High-Risk Alerts */}
            {impersonationResult.risk_level === "HIGH" && (
              <div className="rounded-lg bg-red-100/90 border border-red-300 p-2.5 space-y-2">
                <p className="text-xs font-semibold text-red-900">
                  Automated entry blocked. Manual verification required.
                </p>
                <label className="flex items-start gap-2 text-xs text-red-950 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={guardOverride}
                    onChange={(e) => setGuardOverride(e.target.checked)}
                    className="mt-0.5 rounded border-red-400 text-red-600 focus:ring-red-500"
                  />
                  <span>
                    I have physically checked the visitor&apos;s original ID card and confirmed their identity.
                  </span>
                </label>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* 4. Visitor Details Form */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <UserCheck className="size-4" /> 3. Visitor & Flat Details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createVisit} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="vname">Full Name *</Label>
              <Input
                id="vname"
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                placeholder="Enter visitor's name"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="vphone">Phone</Label>
              <Input
                id="vphone"
                type="tel"
                value={visitorPhone}
                onChange={(e) => setVisitorPhone(e.target.value)}
                placeholder="e.g. 9876543210"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="purpose">Purpose *</Label>
              <Input
                id="purpose"
                placeholder="e.g. Delivery, Guest Visit, Maintenance"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="flat">Visiting Flat *</Label>
              <select
                id="flat"
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                value={flatId}
                onChange={(e) => setFlatId(e.target.value)}
                required
              >
                <option value="">Select visiting flat…</option>
                {flats.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.building ? `${f.building} - ` : ""}Flat {f.flatNumber}
                  </option>
                ))}
              </select>
            </div>

            {formError && (
              <p className="text-xs text-destructive font-medium bg-destructive/10 p-2 rounded">
                {formError}
              </p>
            )}

            <Button
              type="submit"
              className={`w-full ${
                impersonationResult?.risk_level === "HIGH" && !guardOverride
                  ? "bg-slate-400 hover:bg-slate-400 cursor-not-allowed"
                  : "bg-violet-600 hover:bg-violet-700"
              }`}
              disabled={creating || (impersonationResult?.risk_level === "HIGH" && !guardOverride)}
            >
              {creating ? (
                <>
                  <RefreshCw className="size-4 mr-2 animate-spin" /> Creating Visit Request…
                </>
              ) : (
                "Send Approval Request to Resident →"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useRef, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import {
  Camera,
  CheckCircle,
  XCircle,
  AlertCircle,
  User,
  RefreshCw,
  Clock,
  Bell,
  Briefcase,
} from "lucide-react";

type StaffFlat = {
  id: string;
  flatNumber: string;
  building?: string | null;
};

type StaffMatch = {
  id: string;
  name: string;
  role: string;
  phone?: string | null;
  clearanceLevel?: string;
  allowedTimeWindow?: { start: string; end: string };
  flatId?: string | null;
  flatNumber?: string | null;
  building?: string | null;
  assignedFlats?: StaffFlat[];
};

type IdentifyResult = {
  action: "auto_entry" | "collect_info" | "escalate";
  trust_level: number;
  person_type: string;
  resident?: { id: string; name: string; flatNumber: string; building?: string };
  staff?: StaffMatch;
  staff_name?: string;
  staff_flat?: string;
  similarity?: number;
  entry_log_id?: string;
  photo_url?: string;
  message?: string;
  reason?: string;
};

type EscalationPoll = {
  visitId: string;
  status: "pending" | "approved" | "rejected" | "exited";
  latestApproval?: { status: string; note?: string | null; notes?: string | null } | null;
};

export default function IdentifyPage() {
  const { data: session } = useSession();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOn, setCameraOn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<IdentifyResult | null>(null);
  const [error, setError] = useState("");

  // Escalation state for after-hours domestic staff
  const [selectedFlatId, setSelectedFlatId] = useState("");
  const [escalating, setEscalating] = useState(false);
  const [escalationVisitId, setEscalationVisitId] = useState<string | null>(null);
  const [escalationError, setEscalationError] = useState("");

  // Fetch all flats as fallback if staff has no flat assignment
  const { data: allFlats = [] } = useQuery<StaffFlat[]>({
    queryKey: ["flats"],
    queryFn: () => fetch("/api/flats").then((r) => r.json()),
    enabled: result?.action === "escalate",
  });

  // Poll escalation visit status every 3s once submitted
  const { data: escalationStatus } = useQuery<EscalationPoll>({
    queryKey: ["escalation-status", escalationVisitId],
    queryFn: () => fetch(`/api/visits/${escalationVisitId}/status`).then((r) => r.json()),
    enabled: !!escalationVisitId,
    refetchInterval: (query) => {
      const s = query.state.data?.status;
      return !s || s === "pending" ? 3_000 : false;
    },
  });

  const startCamera = useCallback(async () => {
    setError("");
    setResult(null);
    setEscalationVisitId(null);
    setEscalationError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch {
      setError("Could not access camera. Please allow camera permissions.");
    }
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  const captureAndIdentify = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;
    setLoading(true);
    setError("");

    const canvas = canvasRef.current;
    const video = videoRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);

    canvas.toBlob(async (blob) => {
      if (!blob) {
        setLoading(false);
        return;
      }

      const form = new FormData();
      form.append("photo", blob, "capture.jpg");
      if (session?.user.gateId) form.append("gateId", session.user.gateId);
      if (session?.user.id) form.append("guardId", session.user.id);

      try {
        const res = await fetch("/api/gate-ops/identify", { method: "POST", body: form });
        const data: IdentifyResult & { error?: string } = await res.json();
        if (!res.ok) throw new Error(data.error || "Identification failed");
        setResult(data);

        if (data.action === "escalate" && data.staff) {
          const defaultFlat = data.staff.assignedFlats?.[0]?.id || data.staff.flatId || "";
          setSelectedFlatId(defaultFlat);
        }

        if (data.action === "collect_info") {
          try {
            sessionStorage.setItem("pendingVisitorFace", canvas.toDataURL("image/jpeg", 0.9));
            if (data.photo_url) sessionStorage.setItem("pendingVisitorFaceUrl", data.photo_url);
          } catch {}
        }
        stopCamera();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    }, "image/jpeg", 0.9);
  }, [session, stopCamera]);

  async function requestAfterHoursApproval() {
    if (!result?.staff) return;
    const targetFlatId = selectedFlatId || result.staff.flatId;
    if (!targetFlatId) {
      setEscalationError("Please select which flat to notify.");
      return;
    }

    setEscalating(true);
    setEscalationError("");

    try {
      const windowStr = result.staff.allowedTimeWindow
        ? `${result.staff.allowedTimeWindow.start}–${result.staff.allowedTimeWindow.end}`
        : "permitted hours";

      const res = await fetch("/api/visits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gateId: session?.user.gateId || "",
          guardId: session?.user.id || "",
          flatId: targetFlatId,
          visitType: "staff_after_hours",
          purpose: `After-hours staff access (${result.staff.role}) outside ${windowStr}`,
          visitorName: `${result.staff.name} (Staff - ${result.staff.role})`,
          visitorPhone: result.staff.phone || undefined,
          photoUrl: result.photo_url,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Escalation request failed");
      setEscalationVisitId(data.visit.id);
    } catch (err) {
      setEscalationError((err as Error).message);
    } finally {
      setEscalating(false);
    }
  }

  const reset = () => {
    setResult(null);
    setError("");
    setEscalationVisitId(null);
    setEscalationError("");
    setSelectedFlatId("");
  };

  const flatChoices =
    result?.staff?.assignedFlats && result.staff.assignedFlats.length > 0
      ? result.staff.assignedFlats
      : allFlats;

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Face Identification</h1>
        <p className="text-sm text-muted-foreground">
          Capture face to auto-identify residents, domestic staff, or begin visitor verification
        </p>
      </div>

      {/* Camera Card */}
      {!result && (
        <Card>
          <CardContent className="p-4 space-y-4">
            <div className="relative bg-black rounded-lg overflow-hidden aspect-video flex items-center justify-center">
              <video
                ref={videoRef}
                className={`w-full h-full object-cover ${cameraOn ? "" : "hidden"}`}
                muted
                playsInline
              />
              {!cameraOn && (
                <div className="text-center text-muted-foreground">
                  <Camera className="size-12 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Camera off</p>
                </div>
              )}
            </div>
            <canvas ref={canvasRef} className="hidden" />

            <div className="flex gap-2">
              {!cameraOn ? (
                <Button onClick={startCamera} className="flex-1">
                  <Camera className="size-4 mr-2" /> Start Camera
                </Button>
              ) : (
                <>
                  <Button onClick={captureAndIdentify} className="flex-1" disabled={loading}>
                    {loading ? (
                      <>
                        <RefreshCw className="size-4 mr-2 animate-spin" /> Identifying…
                      </>
                    ) : (
                      "📸 Capture & Identify"
                    )}
                  </Button>
                  <Button variant="outline" onClick={stopCamera}>
                    Cancel
                  </Button>
                </>
              )}
            </div>
            {error && <p className="text-sm text-destructive text-center">{error}</p>}
          </CardContent>
        </Card>
      )}

      {/* Result Card */}
      {result && (
        <Card
          className={
            result.action === "auto_entry"
              ? "border-green-300"
              : result.action === "escalate"
              ? "border-yellow-400"
              : "border-orange-300"
          }
        >
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              {result.action === "auto_entry" ? (
                <CheckCircle className="size-5 text-green-600" />
              ) : result.action === "escalate" ? (
                <AlertCircle className="size-5 text-yellow-600" />
              ) : (
                <XCircle className="size-5 text-orange-600" />
              )}
              <CardTitle className="text-base">
                {result.action === "auto_entry"
                  ? "Identity Confirmed"
                  : result.action === "escalate"
                  ? "After-Hours Escalation Required"
                  : "Unknown Person"}
              </CardTitle>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {/* Resident Match Details */}
            {result.resident && (
              <div className="bg-muted/50 rounded-lg p-3 space-y-1">
                <div className="flex items-center gap-2">
                  <User className="size-4 text-muted-foreground" />
                  <p className="font-semibold">{result.resident.name}</p>
                </div>
                <p className="text-sm text-muted-foreground">
                  {result.resident.building ? `${result.resident.building}, ` : ""}Flat {result.resident.flatNumber}
                </p>
              </div>
            )}

            {/* Domestic Staff Match Details */}
            {result.staff && (
              <div className="bg-muted/50 rounded-lg p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Briefcase className="size-4 text-violet-600" />
                    <p className="font-semibold">{result.staff.name}</p>
                  </div>
                  <Badge variant="outline" className="capitalize text-xs">
                    {result.staff.role}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {result.staff.flatNumber
                    ? `${result.staff.building ? `${result.staff.building}, ` : ""}Flat ${result.staff.flatNumber}`
                    : "Assigned Staff"}
                  {result.staff.phone ? ` · ${result.staff.phone}` : ""}
                </p>
                {result.staff.allowedTimeWindow && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Clock className="size-3" />
                    Permitted Hours: {result.staff.allowedTimeWindow.start} – {result.staff.allowedTimeWindow.end}
                  </p>
                )}
              </div>
            )}

            <div className="flex gap-2 flex-wrap">
              <Badge variant="outline">Type: {result.person_type}</Badge>
              <Badge variant="outline">Trust: {result.trust_level}/5</Badge>
              {result.similarity != null && (
                <Badge variant="outline">Match: {(result.similarity * 100).toFixed(1)}%</Badge>
              )}
            </div>

            {result.message && <p className="text-sm text-muted-foreground">{result.message}</p>}
            {result.reason && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2.5 font-medium">
                ⚠ {result.reason}
              </p>
            )}
            {result.entry_log_id && (
              <p className="text-xs text-green-700 font-medium">✓ Entry logged automatically</p>
            )}

            {/* Escalation Flow for After-Hours Staff */}
            {result.action === "escalate" && result.staff && !escalationVisitId && (
              <div className="space-y-2.5 pt-2 border-t">
                {flatChoices.length > 0 && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">
                      Notify Resident of Flat:
                    </label>
                    <select
                      className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                      value={selectedFlatId}
                      onChange={(e) => setSelectedFlatId(e.target.value)}
                    >
                      <option value="">Select flat to notify…</option>
                      {flatChoices.map((f) => (
                        <option key={f.id} value={f.id}>
                          Flat {f.flatNumber} {f.building ? `(${f.building})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {escalationError && <p className="text-xs text-destructive">{escalationError}</p>}

                <Button
                  onClick={requestAfterHoursApproval}
                  disabled={escalating}
                  className="w-full bg-amber-600 hover:bg-amber-700 text-white"
                >
                  {escalating ? (
                    <>
                      <RefreshCw className="size-4 mr-2 animate-spin" /> Sending Alert…
                    </>
                  ) : (
                    <>
                      <Bell className="size-4 mr-2" /> Request Resident Override Approval
                    </>
                  )}
                </Button>
              </div>
            )}

            {/* Live Escalation Poll Status */}
            {escalationVisitId && (
              <div className="border rounded-lg p-3 space-y-2 bg-muted/20">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Resident Override Status</span>
                  <StatusBadge status={escalationStatus?.status ?? "pending"} />
                </div>
                {(!escalationStatus || escalationStatus.status === "pending") && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <RefreshCw className="size-3 animate-spin" /> Waiting for resident decision…
                  </p>
                )}
                {escalationStatus?.status === "approved" && (
                  <p className="text-xs text-green-700 font-medium">
                    ✓ Resident approved after-hours entry! Entry log created.
                  </p>
                )}
                {escalationStatus?.status === "rejected" && (
                  <p className="text-xs text-destructive font-medium">
                    ✕ Resident denied entry.
                  </p>
                )}
                {(escalationStatus?.latestApproval?.note || escalationStatus?.latestApproval?.notes) && (
                  <p className="text-xs text-muted-foreground">
                    Note: &ldquo;{escalationStatus.latestApproval.note || escalationStatus.latestApproval.notes}&rdquo;
                  </p>
                )}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              {result.action === "collect_info" && (
                <Button
                  className="flex-1"
                  onClick={() => {
                    window.location.href = "/guard/visitor";
                  }}
                >
                  Collect Visitor Info
                </Button>
              )}
              <Button variant="outline" onClick={reset} className="flex-1">
                Identify Another
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

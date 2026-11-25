"use client";

import { useState, useRef, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Camera,
  Car,
  RefreshCw,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Search,
  ShieldCheck,
  UserCheck,
  ArrowRight,
  Edit3,
  Video,
  UploadCloud,
} from "lucide-react";

type PlateResult = {
  matched: boolean;
  plate_number: string | null;
  normalized?: string;
  confidence?: number;
  plateImageUrl?: string;
  vehicle?: {
    id: string;
    vehicleNumber: string;
    type?: string;
    make?: string;
    residentId: string;
    owner: { name: string; flatNumber: string; building?: string };
  } | null;
  message?: string;
};

type EntrySuccess = {
  entryLogId: string;
  vehicleNumber: string;
  personName: string;
  flatInfo: string;
  personType: string;
  entryTime: string;
};

export default function PlateScanPage() {
  const { data: session } = useSession();
  const router = useRouter();

  // Mode: "camera" | "upload" | "manual"
  const [mode, setMode] = useState<"camera" | "upload" | "manual">("upload");

  // Camera stream refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [loggingEntry, setLoggingEntry] = useState(false);
  const [result, setResult] = useState<PlateResult | null>(null);
  const [error, setError] = useState("");
  const [entrySuccess, setEntrySuccess] = useState<EntrySuccess | null>(null);

  // Manual plate input / editing
  const [manualInput, setManualInput] = useState("");
  const [isEditingPlate, setIsEditingPlate] = useState(false);
  const [editedPlate, setEditedPlate] = useState("");

  // Start live webcam
  const startCamera = useCallback(async () => {
    setError("");
    setResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setError("Unable to access camera. Please allow camera permissions or use upload mode.");
    }
  }, []);

  // Stop camera
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  // Capture frame from webcam and scan
  const captureAndScan = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;
    setScanning(true);
    setError("");

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setScanning(false);
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(async (blob) => {
      if (!blob) {
        setScanning(false);
        setError("Failed to capture image frame.");
        return;
      }
      stopCamera();
      const file = new File([blob], `plate_${Date.now()}.jpg`, { type: "image/jpeg" });
      await sendScanRequest(file);
    }, "image/jpeg");
  }, [stopCamera]);

  // Send photo to scan-plate API
  async function sendScanRequest(file?: File, plateNumberText?: string) {
    setScanning(true);
    setError("");
    setResult(null);
    setEntrySuccess(null);
    setIsEditingPlate(false);

    const form = new FormData();
    if (file) {
      form.append("photo", file);
    }
    if (plateNumberText) {
      form.append("manualPlate", plateNumberText);
    }

    try {
      const res = await fetch("/api/gate-ops/scan-plate", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Plate scanning failed");
      setResult(data);
      setEditedPlate(data.normalized || data.plate_number || "");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setScanning(false);
    }
  }

  // Handle re-check with edited plate number
  async function handleRecheck() {
    if (!editedPlate.trim()) return;
    await sendScanRequest(undefined, editedPlate.trim());
  }

  // One-click log entry (for resident or visitor vehicle)
  async function handleLogVehicleEntry(type: "resident" | "visitor") {
    if (!result) return;
    setLoggingEntry(true);
    setError("");

    const vehicleNumber = editedPlate || result.normalized || result.plate_number || "UNKNOWN";
    const isResident = type === "resident" && result.vehicle;

    try {
      const res = await fetch("/api/gate-ops/entry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gateId: session?.user.gateId || "",
          guardId: session?.user.id || "",
          personType: isResident ? "resident" : "visitor",
          personId: isResident ? result.vehicle!.residentId : "unknown",
          method: "plate",
          vehicleNumber,
          confidence: result.confidence ?? 1.0,
          plateScan: {
            plateImageUrl: result.plateImageUrl || "",
            extractedNumber: vehicleNumber,
            ocrConfidence: result.confidence ?? 1.0,
            manualOverride: isEditingPlate ? editedPlate : undefined,
            matchedVehicleId: isResident ? result.vehicle!.id : null,
            verificationStatus: isResident ? "verified" : "unverified",
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log vehicle entry");

      setEntrySuccess({
        entryLogId: data.entryLogId,
        vehicleNumber,
        personName: isResident ? result.vehicle!.owner.name : "Visitor Vehicle",
        flatInfo: isResident
          ? `${result.vehicle!.owner.building ? result.vehicle!.owner.building + ", " : ""}Flat ${result.vehicle!.owner.flatNumber}`
          : "N/A",
        personType: isResident ? "Resident" : "Visitor",
        entryTime: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      });
      setResult(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoggingEntry(false);
    }
  }

  function resetAll() {
    setResult(null);
    setEntrySuccess(null);
    setError("");
    setIsEditingPlate(false);
    setEditedPlate("");
    setManualInput("");
    stopCamera();
  }

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-2">
          <Car className="size-6 text-primary" />
          License Plate Scanner
        </h1>
        <p className="text-sm text-muted-foreground">
          Scan or search a vehicle plate for instant 1-click resident entry (Trust Level 4).
        </p>
      </div>

      {/* SUCCESS CONFIRMATION STATE */}
      {entrySuccess && (
        <Card className="border-green-400 bg-green-50/50">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <CheckCircle className="size-6 text-green-600" />
              <div>
                <CardTitle className="text-lg text-green-900">Vehicle Entry Logged!</CardTitle>
                <CardDescription className="text-green-700">
                  Access granted at {session?.user.gateName || "Gate"} · Trust Level 4
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="bg-white rounded-lg p-3 border border-green-200 space-y-2 text-sm">
              <div className="flex justify-between items-center border-b pb-1.5">
                <span className="text-muted-foreground">Entry Log ID:</span>
                <span className="font-mono text-xs font-semibold">{entrySuccess.entryLogId.slice(0, 8)}…</span>
              </div>
              <div className="flex justify-between items-center border-b pb-1.5">
                <span className="text-muted-foreground">Plate Number:</span>
                <span className="font-mono font-bold text-base tracking-wider">{entrySuccess.vehicleNumber}</span>
              </div>
              <div className="flex justify-between items-center border-b pb-1.5">
                <span className="text-muted-foreground">Owner / Type:</span>
                <span className="font-semibold">{entrySuccess.personName} ({entrySuccess.personType})</span>
              </div>
              {entrySuccess.flatInfo !== "N/A" && (
                <div className="flex justify-between items-center border-b pb-1.5">
                  <span className="text-muted-foreground">Residence:</span>
                  <span className="font-medium">{entrySuccess.flatInfo}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Time:</span>
                <span className="font-medium">{entrySuccess.entryTime}</span>
              </div>
            </div>

            <Button onClick={resetAll} className="w-full bg-green-600 hover:bg-green-700 text-white font-medium">
              <Car className="size-4 mr-2" />
              Scan Next Vehicle
            </Button>
          </CardContent>
        </Card>
      )}

      {/* INPUT / SCAN MODES */}
      {!entrySuccess && !result && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex gap-2">
              <Button
                variant={mode === "upload" ? "default" : "outline"}
                size="sm"
                className="flex-1"
                onClick={() => { setMode("upload"); stopCamera(); }}
              >
                <UploadCloud className="size-3.5 mr-1.5" /> Photo Upload
              </Button>
              <Button
                variant={mode === "camera" ? "default" : "outline"}
                size="sm"
                className="flex-1"
                onClick={() => { setMode("camera"); startCamera(); }}
              >
                <Video className="size-3.5 mr-1.5" /> Live Camera
              </Button>
              <Button
                variant={mode === "manual" ? "default" : "outline"}
                size="sm"
                className="flex-1"
                onClick={() => { setMode("manual"); stopCamera(); }}
              >
                <Search className="size-3.5 mr-1.5" /> Plate Search
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 pt-1">
            {/* LIVE CAMERA MODE */}
            {mode === "camera" && (
              <div className="space-y-3">
                <div className="relative rounded-lg overflow-hidden bg-black aspect-video flex items-center justify-center">
                  <video ref={videoRef} playsInline autoPlay muted className="w-full h-full object-cover" />
                  <canvas ref={canvasRef} className="hidden" />
                  {!cameraActive && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-white bg-black/70 p-4 text-center">
                      <Camera className="size-8 mb-2 opacity-70" />
                      <p className="text-sm">Camera inactive</p>
                      <Button size="sm" variant="secondary" className="mt-2" onClick={startCamera}>
                        Start Camera
                      </Button>
                    </div>
                  )}
                </div>

                {cameraActive && (
                  <div className="flex gap-2">
                    <Button
                      onClick={captureAndScan}
                      disabled={scanning}
                      className="flex-1 bg-primary text-primary-foreground font-semibold"
                    >
                      {scanning ? (
                        <><RefreshCw className="size-4 mr-2 animate-spin" /> Reading Plate…</>
                      ) : (
                        <><Camera className="size-4 mr-2" /> Capture & Scan</>
                      )}
                    </Button>
                    <Button variant="outline" onClick={stopCamera}>
                      Stop
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* FILE UPLOAD MODE */}
            {mode === "upload" && (
              <div className="space-y-3">
                <div
                  onClick={() => fileRef.current?.click()}
                  className="border-2 border-dashed rounded-lg aspect-video flex flex-col items-center justify-center bg-muted/20 hover:bg-muted/30 cursor-pointer transition-colors p-4 text-center"
                >
                  <Car className="size-10 text-muted-foreground/60 mb-2" />
                  <p className="font-medium text-sm">Click to Photograph or Upload Plate</p>
                  <p className="text-xs text-muted-foreground mt-1">Supports camera capture on mobile or vehicle images</p>
                </div>

                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) sendScanRequest(e.target.files[0]);
                  }}
                />

                <Button
                  onClick={() => fileRef.current?.click()}
                  className="w-full"
                  disabled={scanning}
                >
                  {scanning ? (
                    <><RefreshCw className="size-4 mr-2 animate-spin" /> Reading Plate…</>
                  ) : (
                    <><Camera className="size-4 mr-2" /> Select or Photograph Plate</>
                  )}
                </Button>
              </div>
            )}

            {/* MANUAL PLATE SEARCH MODE */}
            {mode === "manual" && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="manualPlate" className="text-xs font-semibold">Enter Vehicle Number</Label>
                  <Input
                    id="manualPlate"
                    placeholder="e.g. DL 8C AQ 1234"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value.toUpperCase())}
                    className="font-mono text-base tracking-wider uppercase"
                  />
                </div>
                <Button
                  onClick={() => sendScanRequest(undefined, manualInput)}
                  disabled={scanning || !manualInput.trim()}
                  className="w-full"
                >
                  {scanning ? (
                    <><RefreshCw className="size-4 mr-2 animate-spin" /> Searching…</>
                  ) : (
                    <><Search className="size-4 mr-2" /> Search Registered Vehicle</>
                  )}
                </Button>
              </div>
            )}

            {error && <p className="text-sm text-destructive text-center">{error}</p>}
          </CardContent>
        </Card>
      )}

      {/* SCAN RESULT CARD */}
      {result && !entrySuccess && (
        <Card className={`border-2 ${result.matched ? "border-green-400 bg-green-50/10" : "border-amber-400 bg-amber-50/10"}`}>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {result.matched ? (
                  <CheckCircle className="size-5 text-green-600" />
                ) : (
                  <AlertTriangle className="size-5 text-amber-600" />
                )}
                <CardTitle className="text-base font-semibold">
                  {result.matched ? "Registered Resident Vehicle" : "Unregistered Plate"}
                </CardTitle>
              </div>
              <Badge variant={result.matched ? "default" : "outline"} className={result.matched ? "bg-green-600" : "text-amber-700 border-amber-300"}>
                {result.matched ? "Trust Level 4" : "Visitor / Unknown"}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Extracted plate number banner */}
            <div className="bg-muted/40 rounded-lg p-3 flex items-center justify-between border">
              <div>
                <span className="text-xs text-muted-foreground uppercase font-medium block">Extracted Plate</span>
                {isEditingPlate ? (
                  <div className="flex items-center gap-2 mt-1">
                    <Input
                      value={editedPlate}
                      onChange={(e) => setEditedPlate(e.target.value.toUpperCase())}
                      className="font-mono text-sm tracking-wider uppercase h-8 w-44"
                    />
                    <Button size="sm" variant="secondary" onClick={handleRecheck} disabled={scanning}>
                      Re-check
                    </Button>
                  </div>
                ) : (
                  <span className="text-xl font-mono font-extrabold tracking-widest text-foreground">
                    {editedPlate || result.normalized || result.plate_number || "—"}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {result.confidence != null && (
                  <Badge variant="outline" className="text-xs">
                    {(result.confidence * 100).toFixed(0)}% OCR
                  </Badge>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  title="Correct plate number"
                  onClick={() => setIsEditingPlate(!isEditingPlate)}
                >
                  <Edit3 className="size-3.5 text-muted-foreground" />
                </Button>
              </div>
            </div>

            {/* Matched Resident Details */}
            {result.matched && result.vehicle && (
              <div className="bg-green-50/80 border border-green-200 rounded-lg p-3.5 space-y-2 text-sm text-green-950">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-base flex items-center gap-1.5">
                    <UserCheck className="size-4 text-green-700" />
                    {result.vehicle.owner.name}
                  </span>
                  <Badge variant="secondary" className="bg-green-200 text-green-900 border-green-300 text-xs">
                    Resident Owner
                  </Badge>
                </div>
                <div className="text-muted-foreground text-xs space-y-0.5">
                  <p>
                    <span className="font-medium text-foreground">Apartment:</span>{" "}
                    {result.vehicle.owner.building ? `${result.vehicle.owner.building}, ` : ""}
                    Flat {result.vehicle.owner.flatNumber}
                  </p>
                  <p>
                    <span className="font-medium text-foreground">Vehicle:</span>{" "}
                    <span className="capitalize">{result.vehicle.type || "Vehicle"}</span> · {result.vehicle.make || "Registered"}
                  </p>
                </div>
              </div>
            )}

            {/* Unregistered Plate Notice */}
            {!result.matched && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 space-y-1">
                <p className="font-medium">No registered resident matches this plate number.</p>
                <p className="text-amber-700">
                  You can log this entry as an unregistered visitor vehicle or register a visitor with flat approval.
                </p>
              </div>
            )}

            {error && <p className="text-sm text-destructive text-center">{error}</p>}

            {/* ACTION BUTTONS */}
            <div className="space-y-2 pt-1">
              {result.matched ? (
                /* ONE-CLICK RESIDENT VEHICLE ENTRY */
                <Button
                  onClick={() => handleLogVehicleEntry("resident")}
                  disabled={loggingEntry}
                  className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold text-base py-5 shadow-sm"
                >
                  {loggingEntry ? (
                    <><RefreshCw className="size-5 mr-2 animate-spin" /> Logging Vehicle Entry…</>
                  ) : (
                    <><Car className="size-5 mr-2" /> 🚗 Log Vehicle Entry (1-Click)</>
                  )}
                </Button>
              ) : (
                /* UNREGISTERED / VISITOR ENTRY OPTIONS */
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    onClick={() => handleLogVehicleEntry("visitor")}
                    disabled={loggingEntry}
                    className="text-xs font-semibold py-4"
                  >
                    {loggingEntry ? <RefreshCw className="size-3.5 animate-spin mr-1" /> : <Car className="size-3.5 mr-1" />}
                    Log Visitor Entry
                  </Button>
                  <Button
                    variant="default"
                    onClick={() =>
                      router.push(`/guard/visitor?vehicleNumber=${encodeURIComponent(editedPlate || result.plate_number || "")}`)
                    }
                    className="text-xs font-semibold py-4"
                  >
                    Register Visitor <ArrowRight className="size-3.5 ml-1" />
                  </Button>
                </div>
              )}

              <Button variant="ghost" size="sm" onClick={resetAll} className="w-full text-xs text-muted-foreground">
                Cancel / Scan Another
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

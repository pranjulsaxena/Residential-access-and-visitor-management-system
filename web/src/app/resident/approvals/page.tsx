"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import {
  CheckCircle,
  XCircle,
  User,
  Clock,
  RefreshCw,
  Bell,
  Volume2,
  VolumeX,
  ShieldCheck,
  AlertTriangle,
  Car,
  Phone,
  MapPin,
  History,
  Send,
} from "lucide-react";

type ImpersonationCheck = {
  result: string;
  similarityScore: number;
  livePhotoUrl?: string;
  idPhotoUrl?: string;
  guardDecision?: string;
  createdAt: string;
};

type Visit = {
  id: string;
  purpose: string;
  status: string;
  photoUrl?: string;
  vehicleNumber?: string;
  createdAt: string;
  gate: { name: string };
  guard: { name: string };
  flat: { flatNumber: string; building?: string };
  visitor: { name: string; phone?: string } | null;
  impersonationChecks: ImpersonationCheck[];
};

type Approval = {
  id: string;
  status: string;
  requestedAt: string;
  visit: Visit;
};

type PastVisit = {
  id: string;
  purpose: string;
  status: string;
  createdAt: string;
  visitor: { name: string; phone?: string } | null;
  gate: { name: string };
  guard: { name: string };
  approval?: {
    status: string;
    note?: string;
    respondedAt?: string;
  } | null;
};

// Quick note chips for fast response
const QUICK_NOTES = [
  "Please send them up",
  "Leave package at security",
  "I'll be right down (5 mins)",
  "Not expecting anyone",
];

export default function ApprovalsPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<"pending" | "history">("pending");

  // Per-visit note dictionary { [visitId]: string }
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [acting, setActing] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>("default");

  // Track previously seen pending approval IDs to detect NEW arrivals
  const previousPendingIds = useRef<Set<string>>(new Set());
  const initialLoadDone = useRef(false);

  // Check notification permission on mount
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotificationPermission(Notification.permission);
    }
  }, []);

  // Web Audio API synthesized doorbell chime (E5 -> C5 melodic chime)
  const playVisitorChime = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();

      const playTone = (freq: number, start: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, ctx.currentTime + start);

        gain.gain.setValueAtTime(0.25, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + duration);
      };

      // Ding-Dong sound
      playTone(659.25, 0, 0.4); // E5
      playTone(523.25, 0.35, 0.7); // C5
    } catch {
      // Audio playback may be blocked if no prior user gesture
    }
  }, [soundEnabled]);

  // Request browser desktop notification permission
  async function requestNotificationPermission() {
    if (typeof window !== "undefined" && "Notification" in window) {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
    }
  }

  // Trigger HTML5 desktop notification
  const triggerDesktopNotification = useCallback((visitorName: string, gateName: string) => {
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      new Notification("Visitor Waiting for Approval", {
        body: `${visitorName} has arrived at ${gateName} and is waiting for your entry approval.`,
        icon: "/favicon.ico",
      });
    }
  }, []);

  // Query: Pending approvals (polling every 3s)
  const {
    data: approvals = [],
    isLoading: isPendingLoading,
    refetch: refetchPending,
  } = useQuery<Approval[]>({
    queryKey: ["pending-approvals"],
    queryFn: () => fetch("/api/visits/pending").then((r) => r.json()),
    refetchInterval: 3_000,
  });

  // Query: History (recent visits)
  const { data: history = [], refetch: refetchHistory } = useQuery<PastVisit[]>({
    queryKey: ["visit-history"],
    queryFn: () => fetch("/api/visits?limit=25").then((r) => r.json()),
    enabled: activeTab === "history",
  });

  // Detect new visitor arrival and trigger chime / notification
  useEffect(() => {
    if (isPendingLoading) return;

    const currentIds = new Set(approvals.map((a) => a.id));

    if (initialLoadDone.current) {
      // Check if any approval is brand new
      for (const id of currentIds) {
        if (!previousPendingIds.current.has(id)) {
          const newApproval = approvals.find((a) => a.id === id);
          const visitorName = newApproval?.visit.visitor?.name || "Visitor";
          const gateName = newApproval?.visit.gate.name || "Gate";

          playVisitorChime();
          triggerDesktopNotification(visitorName, gateName);
          break;
        }
      }
    } else {
      initialLoadDone.current = true;
    }

    previousPendingIds.current = currentIds;
  }, [approvals, isPendingLoading, playVisitorChime, triggerDesktopNotification]);

  // Handle Approve / Reject decision
  async function decide(visitId: string, action: "approve" | "reject") {
    setActing(visitId);
    const visitNote = notes[visitId] || "";

    try {
      const res = await fetch(`/api/visits/${visitId}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: visitNote }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Decision failed");
      }

      // Clear note for this visit
      setNotes((prev) => {
        const next = { ...prev };
        delete next[visitId];
        return next;
      });

      // Invalidate queries to refresh pending list & history
      qc.invalidateQueries({ queryKey: ["pending-approvals"] });
      qc.invalidateQueries({ queryKey: ["visit-history"] });
      refetchPending();
    } catch (err) {
      alert(`Error: ${(err as Error).message}`);
    } finally {
      setActing(null);
    }
  }

  function setCardNote(visitId: string, text: string) {
    setNotes((prev) => ({ ...prev, [visitId]: text }));
  }

  return (
    <div className="max-w-xl mx-auto space-y-4">
      {/* HEADER WITH CONTROLS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Bell className={`size-5 ${approvals.length > 0 ? "text-amber-500 animate-pulse" : "text-primary"}`} />
            Visitor Approvals
            {approvals.length > 0 && (
              <Badge className="bg-amber-500 text-white font-bold ml-1">
                {approvals.length} Waiting
              </Badge>
            )}
          </h1>
          <p className="text-xs text-muted-foreground">Real-time gate check-ins requiring your authorization</p>
        </div>

        {/* Audio & Notification Controls */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playVisitorChime();
            }}
            title={soundEnabled ? "Mute alert chimes" : "Unmute alert chimes"}
            className="text-xs h-8 px-2.5"
          >
            {soundEnabled ? (
              <><Volume2 className="size-3.5 mr-1 text-green-600" /> Sound ON</>
            ) : (
              <><VolumeX className="size-3.5 mr-1 text-muted-foreground" /> Sound OFF</>
            )}
          </Button>

          {soundEnabled && (
            <Button
              variant="ghost"
              size="sm"
              onClick={playVisitorChime}
              title="Test doorbell chime"
              className="text-xs h-8 px-2 text-muted-foreground hover:text-foreground"
            >
              Test Chime
            </Button>
          )}

          {notificationPermission === "default" && (
            <Button
              variant="secondary"
              size="sm"
              onClick={requestNotificationPermission}
              className="text-xs h-8 px-2"
            >
              Enable Push
            </Button>
          )}
        </div>
      </div>

      {/* TABS: PENDING vs HISTORY */}
      <div className="flex gap-2 border-b pb-2">
        <Button
          variant={activeTab === "pending" ? "default" : "ghost"}
          size="sm"
          className="text-xs"
          onClick={() => setActiveTab("pending")}
        >
          Pending Approvals
          {approvals.length > 0 && (
            <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-amber-400 text-black text-[10px] font-bold">
              {approvals.length}
            </span>
          )}
        </Button>
        <Button
          variant={activeTab === "history" ? "default" : "ghost"}
          size="sm"
          className="text-xs"
          onClick={() => {
            setActiveTab("history");
            refetchHistory();
          }}
        >
          <History className="size-3.5 mr-1.5" /> Recent Decisions
        </Button>
      </div>

      {/* ============================================================== */}
      {/* TAB 1: PENDING APPROVALS */}
      {/* ============================================================== */}
      {activeTab === "pending" && (
        <div className="space-y-4">
          {/* URGENT NOTIFICATION BANNER */}
          {approvals.length > 0 && (
            <div className="bg-amber-500/15 border-2 border-amber-500/30 rounded-xl p-3 flex items-center gap-3 animate-pulse">
              <div className="bg-amber-500 text-white rounded-full p-2 shrink-0">
                <Bell className="size-5 animate-bounce" />
              </div>
              <div>
                <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                  {approvals.length} Visitor{approvals.length > 1 ? "s are" : " is"} waiting at the gate!
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  Please review their biometric identity and confirm access below.
                </p>
              </div>
            </div>
          )}

          {isPendingLoading && (
            <div className="text-center py-12 text-muted-foreground space-y-2">
              <RefreshCw className="size-6 animate-spin mx-auto text-primary" />
              <p className="text-xs">Checking with security gates…</p>
            </div>
          )}

          {!isPendingLoading && approvals.length === 0 && (
            <Card className="border-dashed">
              <CardContent className="text-center py-12 text-muted-foreground space-y-2">
                <CheckCircle className="size-10 mx-auto text-green-600/60" />
                <p className="text-base font-semibold text-foreground">You're All Caught Up!</p>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                  No visitors are currently waiting at the gate for your flat. A chime will sound immediately when someone arrives.
                </p>
              </CardContent>
            </Card>
          )}

          {approvals.map((approval) => {
            const v = approval.visit;
            const impCheck = v.impersonationChecks?.[0];
            const isMatch = impCheck?.result === "pass";
            const isMismatch = impCheck?.result === "fail" || impCheck?.result === "mismatch" || impCheck?.result === "high_risk";
            const cardNote = notes[v.id] ?? "";

            return (
              <Card
                key={approval.id}
                className={`border-2 transition-all shadow-sm ${
                  isMismatch
                    ? "border-destructive/60 bg-red-50/10"
                    : "border-amber-400/80 bg-amber-50/10"
                }`}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <User className="size-4 text-primary" />
                        <CardTitle className="text-lg font-bold">
                          {v.visitor?.name ?? "Unknown Visitor"}
                        </CardTitle>
                      </div>
                      <CardDescription className="text-xs mt-0.5 flex items-center gap-2 text-muted-foreground">
                        <MapPin className="size-3 text-muted-foreground" />
                        {v.gate.name} · Guard: {v.guard.name}
                      </CardDescription>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <StatusBadge status="pending" />
                      <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                        <Clock className="size-3" />
                        {new Date(approval.requestedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Visitor details grid */}
                  <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-lg text-xs">
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Phone Number</span>
                      <p className="font-medium font-mono flex items-center gap-1 mt-0.5">
                        <Phone className="size-3 text-muted-foreground" />
                        {v.visitor?.phone || "Not provided"}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Purpose of Visit</span>
                      <p className="font-semibold text-foreground mt-0.5">{v.purpose || "General Visit"}</p>
                    </div>
                    {v.vehicleNumber && (
                      <div className="col-span-2 pt-1 border-t flex items-center gap-2">
                        <Car className="size-3.5 text-muted-foreground" />
                        <span className="text-muted-foreground">Vehicle:</span>
                        <span className="font-mono font-bold tracking-wider">{v.vehicleNumber}</span>
                      </div>
                    )}
                  </div>

                  {/* Anti-Impersonation Biometric Check Card */}
                  {impCheck && (
                    <div
                      className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                        isMatch
                          ? "bg-green-50 border-green-200 text-green-950"
                          : "bg-red-50 border-red-300 text-red-950"
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <div className="flex items-center gap-1.5">
                          {isMatch ? (
                            <ShieldCheck className="size-4 text-green-600" />
                          ) : (
                            <AlertTriangle className="size-4 text-red-600" />
                          )}
                          <span>
                            {isMatch ? "Biometric ID Verified (Trust Level 2)" : "🚨 Potential Impersonation Risk"}
                          </span>
                        </div>
                        <Badge
                          variant={isMatch ? "secondary" : "destructive"}
                          className={`text-[10px] px-1.5 py-0 ${isMatch ? "bg-green-200 text-green-900" : ""}`}
                        >
                          {(impCheck.similarityScore * 100).toFixed(0)}% Face Match
                        </Badge>
                      </div>

                      <p className="text-[11px] opacity-90">
                        {isMatch
                          ? "Live webcam capture matched the visitor's government ID document photo."
                          : "Live webcam capture DOES NOT match the government ID document photo. Guard override was required."}
                      </p>

                      {impCheck.guardDecision && (
                        <p className="text-[10px] font-mono opacity-80 pt-0.5 border-t border-black/10">
                          Security Gate Note: Guard allowed pending resident confirmation.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Quick Note Chips */}
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground font-medium">
                      Quick Instruction to Guard (Optional):
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_NOTES.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setCardNote(v.id, chip)}
                          className={`text-[11px] px-2 py-1 rounded-md border transition-colors ${
                            cardNote === chip
                              ? "bg-primary text-primary-foreground border-primary font-medium"
                              : "bg-background hover:bg-muted text-muted-foreground border-border"
                          }`}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>

                    <Input
                      placeholder="Or type a custom note for security guard…"
                      value={cardNote}
                      onChange={(e) => setCardNote(v.id, e.target.value)}
                      className="text-xs h-8 mt-1"
                    />
                  </div>

                  {/* Action Buttons */}
                  <div className="flex gap-2 pt-1">
                    <Button
                      onClick={() => decide(v.id, "approve")}
                      disabled={acting === v.id}
                      className="flex-1 bg-green-600 hover:bg-green-700 text-white font-semibold text-sm py-5 shadow-sm"
                    >
                      {acting === v.id ? (
                        <RefreshCw className="size-4 animate-spin mr-1" />
                      ) : (
                        <CheckCircle className="size-4 mr-1.5" />
                      )}
                      Approve Entry
                    </Button>

                    <Button
                      variant="destructive"
                      onClick={() => decide(v.id, "reject")}
                      disabled={acting === v.id}
                      className="flex-1 font-semibold text-sm py-5 shadow-sm"
                    >
                      {acting === v.id ? (
                        <RefreshCw className="size-4 animate-spin mr-1" />
                      ) : (
                        <XCircle className="size-4 mr-1.5" />
                      )}
                      Reject Entry
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: RECENT DECISIONS / HISTORY */}
      {/* ============================================================== */}
      {activeTab === "history" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Recent Visitor Approvals & Check-ins</CardTitle>
            <CardDescription className="text-xs">
              History of visitors who requested access to your flat
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {history.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">No visit history yet.</p>
            ) : (
              history.map((item) => (
                <div key={item.id} className="p-4 flex items-center justify-between text-xs hover:bg-muted/30">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-sm text-foreground">
                      {item.visitor?.name || "Visitor"}
                    </p>
                    <p className="text-muted-foreground">
                      {item.purpose} · {item.gate?.name || "Main Gate"}
                    </p>
                    {item.approval?.note && (
                      <p className="text-muted-foreground italic text-[11px]">
                        Note: "{item.approval.note}"
                      </p>
                    )}
                    <p className="text-[10px] text-muted-foreground font-mono">
                      {new Date(item.createdAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    <StatusBadge status={item.status} />
                    {item.approval?.respondedAt && (
                      <span className="text-[10px] text-muted-foreground">
                        Decided in {Math.max(1, Math.round((new Date(item.approval.respondedAt).getTime() - new Date(item.createdAt).getTime()) / 60000))}m
                      </span>
                    )}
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

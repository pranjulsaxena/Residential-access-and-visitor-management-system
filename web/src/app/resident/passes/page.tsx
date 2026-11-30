"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Ticket,
  Plus,
  Clock,
  CheckCircle,
  XCircle,
  Copy,
  Check,
  Ban,
} from "lucide-react";

type GuestPass = {
  id: string;
  guestName: string;
  guestPhone: string | null;
  passCode: string;
  purpose: string | null;
  validFrom: string;
  validUntil: string;
  status: "active" | "used" | "expired" | "revoked";
  usedAt: string | null;
  createdAt: string;
};

function StatusBadge({ status }: { status: GuestPass["status"] }) {
  if (status === "active")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-800">
        <CheckCircle className="h-3 w-3" /> Active
      </span>
    );
  if (status === "used")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800">
        <Check className="h-3 w-3" /> Used
      </span>
    );
  if (status === "revoked")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800">
        <Ban className="h-3 w-3" /> Revoked
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">
      <XCircle className="h-3 w-3" /> Expired
    </span>
  );
}

function PassCodeDisplay({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-2xl font-bold tracking-[0.3em] text-slate-800">
        {code}
      </span>
      <button
        onClick={copy}
        className="text-slate-400 hover:text-slate-700 transition-colors"
        title="Copy code"
      >
        {copied ? (
          <Check className="h-4 w-4 text-green-500" />
        ) : (
          <Copy className="h-4 w-4" />
        )}
      </button>
    </div>
  );
}

function fmt(dt: string) {
  return new Date(dt).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Format Date as YYYY-MM-DDTHH:mm in the user's local timezone for <input type="datetime-local">
function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultFrom() {
  return toLocalDateTimeInput(new Date());
}
function defaultUntil() {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  return toLocalDateTimeInput(d);
}

export default function PassesPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    guestName: "",
    guestPhone: "",
    purpose: "",
    validFrom: defaultFrom(),
    validUntil: defaultUntil(),
  });
  const [formError, setFormError] = useState("");

  const { data: passes = [], isLoading } = useQuery<GuestPass[]>({
    queryKey: ["guest-passes"],
    queryFn: () => fetch("/api/guest-passes").then((r) => r.json()),
    refetchInterval: 30_000,
  });

  const createMutation = useMutation({
    mutationFn: async (data: typeof form) => {
      const payload = {
        ...data,
        validFrom: data.validFrom ? new Date(data.validFrom).toISOString() : undefined,
        validUntil: new Date(data.validUntil).toISOString(),
      };
      const res = await fetch("/api/guest-passes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create pass");
      return json as GuestPass;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["guest-passes"] });
      setShowForm(false);
      setForm({
        guestName: "",
        guestPhone: "",
        purpose: "",
        validFrom: defaultFrom(),
        validUntil: defaultUntil(),
      });
      setFormError("");
    },
    onError: (e: Error) => setFormError(e.message),
  });

  const revokeMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/guest-passes/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to revoke pass");
      return json;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["guest-passes"] });
    },
    onError: (e: Error) => alert(e.message),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!form.guestName.trim()) {
      setFormError("Guest name is required");
      return;
    }
    createMutation.mutate(form);
  }

  const active = passes.filter((p) => p.status === "active");
  const history = passes.filter((p) => p.status !== "active");

  return (
    <div className="max-w-2xl mx-auto space-y-6 p-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Ticket className="h-6 w-6 text-violet-600" />
            Guest Passes
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Issue OTP-based digital passes for expected guests
          </p>
        </div>
        <Button
          onClick={() => setShowForm((v) => !v)}
          className="gap-2 bg-violet-600 hover:bg-violet-700"
        >
          <Plus className="h-4 w-4" />
          New Pass
        </Button>
      </div>

      {/* Create Form */}
      {showForm && (
        <Card className="border-violet-200 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Create Guest Pass</CardTitle>
            <CardDescription>
              A 6-digit OTP will be generated. Share it with your guest to show
              at the gate.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="guestName">Guest Name *</Label>
                  <Input
                    id="guestName"
                    value={form.guestName}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, guestName: e.target.value }))
                    }
                    placeholder="e.g. Rahul Sharma"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="guestPhone">Guest Phone</Label>
                  <Input
                    id="guestPhone"
                    value={form.guestPhone}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, guestPhone: e.target.value }))
                    }
                    placeholder="e.g. 9876543210"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="purpose">Purpose</Label>
                <Input
                  id="purpose"
                  value={form.purpose}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, purpose: e.target.value }))
                  }
                  placeholder="e.g. Birthday party, Plumber visit"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="validFrom">Valid From</Label>
                  <Input
                    id="validFrom"
                    type="datetime-local"
                    value={form.validFrom}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, validFrom: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="validUntil">Valid Until *</Label>
                  <Input
                    id="validUntil"
                    type="datetime-local"
                    value={form.validUntil}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, validUntil: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              {formError && (
                <p className="text-sm text-red-600 font-medium">{formError}</p>
              )}

              <div className="flex gap-2 justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowForm(false);
                    setFormError("");
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="bg-violet-600 hover:bg-violet-700"
                >
                  {createMutation.isPending ? "Generating…" : "Generate Pass"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Active Passes */}
      {isLoading ? (
        <p className="text-sm text-slate-500 text-center py-8">Loading…</p>
      ) : (
        <>
          {active.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">
                Active Passes ({active.length})
              </h2>
              {active.map((pass) => (
                <Card
                  key={pass.id}
                  className="border-green-200 bg-green-50/40 shadow-sm"
                >
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <StatusBadge status={pass.status} />
                          <span className="font-semibold text-slate-800">
                            {pass.guestName}
                          </span>
                          {pass.guestPhone && (
                            <span className="text-xs text-slate-500">
                              · {pass.guestPhone}
                            </span>
                          )}
                        </div>
                        {pass.purpose && (
                          <p className="text-xs text-slate-500 mb-2">
                            {pass.purpose}
                          </p>
                        )}
                        <PassCodeDisplay code={pass.passCode} />
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 h-7 gap-1"
                        disabled={revokeMutation.isPending}
                        onClick={() => {
                          if (confirm(`Revoke guest pass for ${pass.guestName}?`)) {
                            revokeMutation.mutate(pass.id);
                          }
                        }}
                      >
                        <Ban className="h-3 w-3" />
                        Revoke
                      </Button>
                    </div>
                    <div className="mt-3 flex items-center gap-1 text-xs text-slate-500">
                      <Clock className="h-3 w-3" />
                      Valid {fmt(pass.validFrom)} → {fmt(pass.validUntil)}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* History */}
          {history.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">
                History
              </h2>
              {history.map((pass) => (
                <Card key={pass.id} className="shadow-sm opacity-75">
                  <CardContent className="pt-3 pb-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={pass.status} />
                        <span className="font-medium text-slate-700">
                          {pass.guestName}
                        </span>
                        {pass.purpose && (
                          <span className="text-xs text-slate-400">
                            · {pass.purpose}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-sm text-slate-400">
                        {pass.passCode}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      {pass.status === "used" && pass.usedAt
                        ? `Used at ${fmt(pass.usedAt)}`
                        : pass.status === "revoked"
                        ? "Revoked by resident"
                        : `Expired ${fmt(pass.validUntil)}`}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {passes.length === 0 && (
            <div className="text-center py-16 text-slate-400">
              <Ticket className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="font-medium">No guest passes yet</p>
              <p className="text-sm mt-1">
                Create one to let an expected guest enter without approval
                delays.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Shield,
  Plus,
  Edit3,
  Trash2,
  DoorOpen,
  X,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

type Gate = {
  id: string;
  name: string;
  location?: string | null;
  isActive: boolean;
  _count?: { guards: number; entryLogs: number };
};

type Guard = {
  id: string;
  name: string;
  phone?: string | null;
  username: string;
  assignedGateId?: string | null;
  assignedGate?: { id: string; name: string; location?: string | null } | null;
};

export default function GuardsPage() {
  const qc = useQueryClient();

  const { data: guards = [], isLoading } = useQuery<Guard[]>({
    queryKey: ["guards"],
    queryFn: () => fetch("/api/guards").then((r) => r.json()),
  });

  const { data: gates = [] } = useQuery<Gate[]>({
    queryKey: ["gates"],
    queryFn: () => fetch("/api/gates").then((r) => r.json()),
  });

  const activeGates = Array.isArray(gates) ? gates.filter((g) => g.isActive) : [];

  // Add / Edit Guard Form State
  const [showGuardForm, setShowGuardForm] = useState(false);
  const [editingGuard, setEditingGuard] = useState<Guard | null>(null);
  const [gName, setGName] = useState("");
  const [gPhone, setGPhone] = useState("");
  const [gUsername, setGUsername] = useState("");
  const [gPassword, setGPassword] = useState("");
  const [gGateId, setGGateId] = useState("");
  const [gSubmitting, setGSubmitting] = useState(false);
  const [gError, setGError] = useState("");
  const [gSuccess, setGSuccess] = useState("");

  // Add Gate Form State
  const [showGateForm, setShowGateForm] = useState(false);
  const [gateName, setGateName] = useState("");
  const [gateLocation, setGateLocation] = useState("");
  const [gateSubmitting, setGateSubmitting] = useState(false);
  const [gateError, setGateError] = useState("");

  function openNewGuard() {
    setEditingGuard(null);
    setGName("");
    setGPhone("");
    setGUsername("");
    setGPassword("");
    setGGateId(activeGates[0]?.id || "");
    setGError("");
    setGSuccess("");
    setShowGuardForm(true);
  }

  function openEditGuard(guard: Guard) {
    setEditingGuard(guard);
    setGName(guard.name);
    setGPhone(guard.phone || "");
    setGUsername(guard.username);
    setGPassword("");
    setGGateId(guard.assignedGateId || "");
    setGError("");
    setGSuccess("");
    setShowGuardForm(true);
  }

  async function handleGuardSubmit(e: React.FormEvent) {
    e.preventDefault();
    setGError("");
    setGSuccess("");
    setGSubmitting(true);

    try {
      const url = editingGuard ? `/api/guards/${editingGuard.id}` : "/api/guards";
      const method = editingGuard ? "PUT" : "POST";

      const payload: Record<string, unknown> = {
        name: gName.trim(),
        phone: gPhone.trim(),
        username: gUsername.trim(),
        assignedGateId: gGateId || null,
      };
      if (gPassword.trim()) payload.password = gPassword.trim();

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : JSON.stringify(data.error?.fieldErrors || data.error || "Failed to save guard")
        );
      }

      setGSuccess(editingGuard ? `Updated guard ${gName}` : `Registered guard ${gName}`);
      qc.invalidateQueries({ queryKey: ["guards"] });
      qc.invalidateQueries({ queryKey: ["gates"] });
      setTimeout(() => {
        setShowGuardForm(false);
        setGSuccess("");
      }, 900);
    } catch (err) {
      setGError((err as Error).message);
    } finally {
      setGSubmitting(false);
    }
  }

  async function handleDeactivateGuard(guard: Guard) {
    if (!confirm(`Deactivate security guard ${guard.name} (@${guard.username})?`)) return;
    try {
      const res = await fetch(`/api/guards/${guard.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Failed to deactivate");
      }
      qc.invalidateQueries({ queryKey: ["guards"] });
      qc.invalidateQueries({ queryKey: ["gates"] });
    } catch (err) {
      alert((err as Error).message);
    }
  }

  async function handleCreateGate(e: React.FormEvent) {
    e.preventDefault();
    setGateError("");
    setGateSubmitting(true);
    try {
      const res = await fetch("/api/gates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: gateName.trim(), location: gateLocation.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create gate");
      setGateName("");
      setGateLocation("");
      setShowGateForm(false);
      qc.invalidateQueries({ queryKey: ["gates"] });
    } catch (err) {
      setGateError(typeof err === "string" ? err : (err as Error).message);
    } finally {
      setGateSubmitting(false);
    }
  }

  async function handleToggleGate(gate: Gate) {
    try {
      const res = await fetch(`/api/gates/${gate.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !gate.isActive }),
      });
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["gates"] });
      }
    } catch {}
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Security Guards & Gates</h1>
          <p className="text-sm text-muted-foreground">
            Manage active gate personnel, login credentials, and society gate assignments.
          </p>
        </div>
        <Button onClick={openNewGuard} className="gap-1.5">
          <Plus className="size-4" /> Register Guard
        </Button>
      </div>

      {/* Add / Edit Guard Form */}
      {showGuardForm && (
        <Card className="border-primary/30 shadow-md">
          <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">
                {editingGuard ? `Edit Guard: ${editingGuard.name}` : "Register New Security Guard"}
              </CardTitle>
              <CardDescription className="text-xs">
                Guards sign in at the gate terminal using their username and password.
              </CardDescription>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => setShowGuardForm(false)}>
              <X className="size-4" />
            </Button>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={handleGuardSubmit} className="space-y-4">
              {gError && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded text-xs flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0" /> {gError}
                </div>
              )}
              {gSuccess && (
                <div className="p-2.5 bg-green-50 border border-green-200 text-green-700 rounded text-xs flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0" /> {gSuccess}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="g-name">Full Name *</Label>
                  <Input id="g-name" value={gName} onChange={(e) => setGName(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="g-phone">Phone Number</Label>
                  <Input id="g-phone" value={gPhone} onChange={(e) => setGPhone(e.target.value)} placeholder="10-digit phone" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="g-user">Username *</Label>
                  <Input id="g-user" value={gUsername} onChange={(e) => setGUsername(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="g-pass">
                    {editingGuard ? "New Password (leave blank to keep)" : "Password *"}
                  </Label>
                  <Input
                    id="g-pass"
                    type="password"
                    value={gPassword}
                    onChange={(e) => setGPassword(e.target.value)}
                    required={!editingGuard}
                    minLength={6}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="g-gate">Assigned Gate</Label>
                  <select
                    id="g-gate"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    value={gGateId}
                    onChange={(e) => setGGateId(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {activeGates.map((gate) => (
                      <option key={gate.id} value={gate.id}>
                        {gate.name} {gate.location ? `(${gate.location})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowGuardForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={gSubmitting}>
                  {gSubmitting ? <RefreshCw className="size-4 animate-spin mr-1.5" /> : null}
                  {editingGuard ? "Save Changes" : "Create Guard Account"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Guards List */}
      <Card>
        <CardHeader className="py-3 px-4 border-b">
          <CardTitle className="text-sm font-semibold">Active Guards ({guards.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {isLoading && <p className="text-sm text-muted-foreground text-center py-6">Loading…</p>}
          {Array.isArray(guards) &&
            guards.map((g) => (
              <div key={g.id} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/20">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="rounded-full bg-blue-100 p-2 shrink-0">
                    <Shield className="size-4 text-blue-600" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{g.name}</p>
                    <p className="text-xs text-muted-foreground">
                      @{g.username}
                      {g.phone ? ` · ${g.phone}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {g.assignedGate ? (
                    <Badge variant="outline" className="text-xs">{g.assignedGate.name}</Badge>
                  ) : (
                    <Badge variant="secondary" className="text-xs text-muted-foreground">Unassigned</Badge>
                  )}
                  <Button variant="ghost" size="icon-sm" onClick={() => openEditGuard(g)} title="Edit guard">
                    <Edit3 className="size-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => handleDeactivateGuard(g)} title="Deactivate guard">
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          {!isLoading && guards.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">No active guards registered.</p>
          )}
        </CardContent>
      </Card>

      {/* Society Gates Section */}
      <Card>
        <CardHeader className="py-3 px-4 border-b flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <DoorOpen className="size-4 text-primary" /> Society Gates ({gates.length})
            </CardTitle>
          </div>
          <Button size="sm" variant="outline" onClick={() => setShowGateForm(!showGateForm)} className="h-7 text-xs gap-1">
            {showGateForm ? <X className="size-3" /> : <Plus className="size-3" />}
            {showGateForm ? "Cancel" : "Add Gate"}
          </Button>
        </CardHeader>
        <CardContent className="p-0 divide-y">
          {showGateForm && (
            <form onSubmit={handleCreateGate} className="p-4 bg-muted/20 flex flex-col sm:flex-row gap-2 items-end">
              <div className="flex-1 w-full space-y-1">
                <Label htmlFor="gate-name" className="text-xs">Gate Name *</Label>
                <Input
                  id="gate-name"
                  placeholder="e.g. North Gate"
                  value={gateName}
                  onChange={(e) => setGateName(e.target.value)}
                  required
                  className="h-8 text-xs"
                />
              </div>
              <div className="flex-1 w-full space-y-1">
                <Label htmlFor="gate-loc" className="text-xs">Location</Label>
                <Input
                  id="gate-loc"
                  placeholder="e.g. Near Tower C"
                  value={gateLocation}
                  onChange={(e) => setGateLocation(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <Button type="submit" size="sm" disabled={gateSubmitting} className="h-8 text-xs shrink-0">
                Save Gate
              </Button>
              {gateError && <p className="text-xs text-destructive">{gateError}</p>}
            </form>
          )}

          {Array.isArray(gates) &&
            gates.map((gate) => (
              <div key={gate.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{gate.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {gate.location || "Society entrance"} · {gate._count?.guards ?? 0} guard(s) · {gate._count?.entryLogs ?? 0} total logs
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className={`h-7 text-xs ${gate.isActive ? "text-green-700 border-green-300 bg-green-50" : "text-muted-foreground"}`}
                  onClick={() => handleToggleGate(gate)}
                >
                  {gate.isActive ? "Active" : "Inactive"}
                </Button>
              </div>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}

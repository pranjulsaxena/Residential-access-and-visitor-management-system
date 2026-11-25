"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Building,
  Plus,
  Search,
  Edit3,
  Trash2,
  X,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

type Flat = {
  id: string;
  flatNumber: string;
  building?: string | null;
  floor?: number | null;
  residents?: Array<{ id: string; name: string; isPrimary: boolean; role: string }>;
  _count?: { visits: number; guestPasses?: number };
};

export default function FlatsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingFlat, setEditingFlat] = useState<Flat | null>(null);

  const [flatNumber, setFlatNumber] = useState("");
  const [building, setBuilding] = useState("");
  const [floor, setFloor] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const { data: flats = [], isLoading } = useQuery<Flat[]>({
    queryKey: ["flats"],
    queryFn: () => fetch("/api/flats").then((r) => r.json()),
  });

  const filtered = (Array.isArray(flats) ? flats : []).filter(
    (f) =>
      f.flatNumber.toLowerCase().includes(search.toLowerCase()) ||
      (f.building && f.building.toLowerCase().includes(search.toLowerCase()))
  );

  function openNew() {
    setEditingFlat(null);
    setFlatNumber("");
    setBuilding("");
    setFloor("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEdit(flat: Flat) {
    setEditingFlat(flat);
    setFlatNumber(flat.flatNumber);
    setBuilding(flat.building || "");
    setFloor(flat.floor != null ? String(flat.floor) : "");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);

    try {
      const url = editingFlat ? `/api/flats/${editingFlat.id}` : "/api/flats";
      const method = editingFlat ? "PUT" : "POST";

      const payload: Record<string, unknown> = {
        flatNumber: flatNumber.trim(),
        building: building.trim(),
      };
      if (floor.trim() !== "") payload.floor = Number(floor);

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Failed to save flat");
      }

      setSuccess(editingFlat ? `Updated Flat ${flatNumber}` : `Added Flat ${flatNumber}`);
      qc.invalidateQueries({ queryKey: ["flats"] });
      setTimeout(() => {
        setShowForm(false);
        setSuccess("");
      }, 900);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(flat: Flat) {
    if (!confirm(`Delete Flat ${flat.flatNumber}?`)) return;
    try {
      const res = await fetch(`/api/flats/${flat.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cannot delete flat");
      qc.invalidateQueries({ queryKey: ["flats"] });
    } catch (err) {
      alert((err as Error).message);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Flats & Apartments</h1>
          <p className="text-sm text-muted-foreground">
            {Array.isArray(flats) ? flats.length : 0} flats configured in the society
          </p>
        </div>
        <Button onClick={openNew} className="gap-1.5">
          <Plus className="size-4" /> Add Flat
        </Button>
      </div>

      {/* Add / Edit Flat Form */}
      {showForm && (
        <Card className="border-primary/30 shadow-md">
          <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">
                {editingFlat ? `Edit Flat ${editingFlat.flatNumber}` : "Add New Flat"}
              </CardTitle>
              <CardDescription className="text-xs">
                Assign tower/building and floor metadata for flat allocation.
              </CardDescription>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => setShowForm(false)}>
              <X className="size-4" />
            </Button>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded text-xs flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0" /> {error}
                </div>
              )}
              {success && (
                <div className="p-2.5 bg-green-50 border border-green-200 text-green-700 rounded text-xs flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0" /> {success}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="flat-num">Flat Number *</Label>
                  <Input
                    id="flat-num"
                    placeholder="e.g. A-104"
                    value={flatNumber}
                    onChange={(e) => setFlatNumber(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="flat-bld">Building / Tower</Label>
                  <Input
                    id="flat-bld"
                    placeholder="e.g. Tower A"
                    value={building}
                    onChange={(e) => setBuilding(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="flat-flr">Floor</Label>
                  <Input
                    id="flat-flr"
                    type="number"
                    placeholder="e.g. 1"
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? <RefreshCw className="size-4 animate-spin mr-1.5" /> : null}
                  {editingFlat ? "Save Changes" : "Create Flat"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          placeholder="Search by flat number or building…"
          className="pl-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Flats List */}
      <Card>
        <CardContent className="p-0 divide-y">
          {isLoading && <p className="text-sm text-muted-foreground text-center py-6">Loading…</p>}
          {filtered.map((flat) => (
            <div key={flat.id} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/20">
              <div className="flex items-center gap-3 min-w-0">
                <div className="rounded-full bg-muted p-2 shrink-0">
                  <Building className="size-4 text-muted-foreground" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium">Flat {flat.flatNumber}</p>
                    {flat.building && <Badge variant="outline" className="text-[10px]">{flat.building}</Badge>}
                    {flat.floor != null && (
                      <span className="text-xs text-muted-foreground">Floor {flat.floor}</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">
                    {flat.residents && flat.residents.length > 0
                      ? `Residents: ${flat.residents.map((r) => r.name).join(", ")}`
                      : "Unoccupied"}
                    {flat._count?.visits ? ` · ${flat._count.visits} visit(s)` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Badge variant="secondary" className="text-xs">
                  {flat.residents?.length ?? 0} resident(s)
                </Badge>
                <Button variant="ghost" size="icon-sm" onClick={() => openEdit(flat)} title="Edit flat">
                  <Edit3 className="size-3.5" />
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(flat)} title="Delete flat">
                  <Trash2 className="size-3.5 text-destructive" />
                </Button>
              </div>
            </div>
          ))}
          {!isLoading && filtered.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No flats match your search.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

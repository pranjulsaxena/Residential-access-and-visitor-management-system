"use client";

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
import { Ticket, CheckCircle, XCircle, KeyRound } from "lucide-react";

type VerifyResult = {
  success: boolean;
  guestName?: string;
  guestPhone?: string | null;
  purpose?: string | null;
  flat?: string;
  trustLevel?: number;
  message?: string;
  error?: string;
};

export default function GuestPassPage() {
  const [passCode, setPassCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifyResult | null>(null);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (passCode.length !== 6) return;
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch("/api/guest-passes/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passCode }),
      });
      const data = await res.json();
      setResult(data);
    } catch {
      setResult({ success: false, error: "Network error. Please try again." });
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setPassCode("");
    setResult(null);
  }

  return (
    <div className="max-w-sm mx-auto space-y-6 p-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Ticket className="h-6 w-6 text-violet-600" />
          Guest Pass
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Verify a resident-issued 6-digit OTP pass
        </p>
      </div>

      {/* OTP Input */}
      {!result && (
        <Card className="shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-slate-500" />
              Enter Pass Code
            </CardTitle>
            <CardDescription>
              Ask the guest to show their 6-digit pass code
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleVerify} className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor="passCode">6-Digit OTP</Label>
                <Input
                  id="passCode"
                  value={passCode}
                  onChange={(e) =>
                    setPassCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="e.g. 482915"
                  maxLength={6}
                  className="text-center text-2xl font-mono tracking-[0.4em] h-14"
                  autoComplete="off"
                  autoFocus
                />
                <p className="text-xs text-slate-400 text-center">
                  {passCode.length}/6 digits
                </p>
              </div>
              <Button
                type="submit"
                disabled={passCode.length !== 6 || loading}
                className="w-full bg-violet-600 hover:bg-violet-700 h-11 text-base"
              >
                {loading ? "Verifying…" : "Verify Pass"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Result */}
      {result && (
        <div className="space-y-4">
          {result.success ? (
            <Card className="border-green-300 bg-green-50 shadow-sm">
              <CardContent className="pt-5 pb-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-full bg-green-100 p-2">
                    <CheckCircle className="h-8 w-8 text-green-600" />
                  </div>
                  <div>
                    <p className="font-bold text-green-800 text-lg">
                      ✅ Pass Verified
                    </p>
                    <p className="text-xs text-green-600">
                      Trust Level 3 — Guest Pass Entry
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-white border border-green-200 p-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Guest Name</span>
                    <span className="font-semibold text-slate-800">
                      {result.guestName}
                    </span>
                  </div>
                  {result.guestPhone && (
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Phone</span>
                      <span className="font-medium text-slate-700">
                        {result.guestPhone}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Visiting Flat</span>
                    <span className="font-semibold text-slate-800">
                      {result.flat}
                    </span>
                  </div>
                  {result.purpose && (
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Purpose</span>
                      <span className="text-slate-700">{result.purpose}</span>
                    </div>
                  )}
                </div>

                <div className="rounded-lg bg-green-100 px-4 py-2 text-center">
                  <p className="text-sm font-medium text-green-800">
                    Entry Logged — Allow through the gate
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-red-300 bg-red-50 shadow-sm">
              <CardContent className="pt-5 pb-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-full bg-red-100 p-2">
                    <XCircle className="h-8 w-8 text-red-600" />
                  </div>
                  <div>
                    <p className="font-bold text-red-800 text-lg">
                      ❌ Pass Rejected
                    </p>
                    <p className="text-sm text-red-600 mt-0.5">
                      {result.error}
                    </p>
                  </div>
                </div>
                <div className="rounded-lg bg-red-100 px-4 py-2 text-center">
                  <p className="text-sm font-medium text-red-800">
                    Do not allow entry — Contact the resident
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          <Button
            onClick={handleReset}
            variant="outline"
            className="w-full"
          >
            Scan Another Pass
          </Button>
        </div>
      )}
    </div>
  );
}

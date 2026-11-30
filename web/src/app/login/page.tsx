"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Shield, Eye, EyeOff, Lock, User, KeyRound } from "lucide-react";

const DEMO_ACCOUNTS = [
  { label: "Guard", username: "guard1", password: "guard123", badge: "Gate 1" },
  { label: "Resident", username: "rajesh", password: "resident123", badge: "Flat A-101" },
  { label: "Secretary", username: "secretary1", password: "admin123", badge: "Admin" },
];

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const res = await signIn("credentials", {
      username,
      password,
      redirect: false,
    });

    setLoading(false);

    if (res?.error) {
      setError("Invalid username or password. Please try again.");
    } else {
      router.push("/");
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center text-white space-y-2">
          <div className="inline-flex items-center justify-center rounded-2xl bg-primary p-3.5 shadow-lg shadow-primary/30">
            <Shield className="size-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">RAVS Gate &amp; Access</h1>
          <p className="text-xs text-slate-300">
            AI-Assisted Residential Security &amp; Visitor Management
          </p>
        </div>

        <Card className="shadow-2xl border-slate-200/90 bg-white">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Sign In</CardTitle>
            <CardDescription className="text-xs">
              Enter your society portal credentials or pick a demo role below
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="username" className="text-xs font-medium">
                  Username
                </Label>
                <div className="relative">
                  <User className="size-4 text-muted-foreground absolute left-3 top-2.5" />
                  <Input
                    id="username"
                    type="text"
                    placeholder="guard1 / rajesh / secretary1"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    autoComplete="username"
                    className="pl-9 h-9"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-xs font-medium">
                  Password
                </Label>
                <div className="relative">
                  <Lock className="size-4 text-muted-foreground absolute left-3 top-2.5" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    className="pl-9 pr-9 h-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground p-0.5"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <p className="text-xs text-destructive text-center bg-destructive/10 border border-destructive/20 rounded-md py-2 px-3">
                  {error}
                </p>
              )}

              <Button type="submit" className="w-full h-10 font-semibold" disabled={loading}>
                {loading ? "Signing in…" : "Sign In"}
              </Button>
            </form>

            {/* Quick Demo Credentials */}
            <div className="pt-3 border-t space-y-2">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1 font-medium">
                <KeyRound className="size-3" /> Quick Demo Fill:
              </p>
              <div className="grid grid-cols-3 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => {
                      setUsername(acc.username);
                      setPassword(acc.password);
                      setError("");
                    }}
                    className="text-left p-2 rounded-lg border bg-muted/30 hover:bg-primary/5 hover:border-primary/40 transition-colors"
                  >
                    <span className="block text-xs font-semibold text-foreground">{acc.label}</span>
                    <span className="block text-[10px] text-muted-foreground">{acc.badge}</span>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

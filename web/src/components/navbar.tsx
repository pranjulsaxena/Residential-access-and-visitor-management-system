"use client";

import { signOut, useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Shield, LogOut } from "lucide-react";

const roleColors: Record<string, string> = {
  guard: "bg-blue-50 text-blue-700 border-blue-200",
  resident: "bg-emerald-50 text-emerald-700 border-emerald-200",
  secretary: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

export function Navbar() {
  const { data: session } = useSession();
  const user = session?.user;

  const initials = (user?.name || "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="border-b bg-background/85 backdrop-blur-md px-4 sm:px-6 py-2.5 flex items-center justify-between sticky top-0 z-20">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-primary p-2 shadow-sm">
          <Shield className="size-4 text-primary-foreground" />
        </div>
        <div className="leading-tight">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm tracking-tight">RAVS</span>
            {user?.gateName && (
              <Badge variant="secondary" className="text-[11px] font-medium px-2 py-0">
                {user.gateName}
              </Badge>
            )}
            {user?.flatNumber && (
              <Badge variant="secondary" className="text-[11px] font-medium px-2 py-0">
                Flat {user.flatNumber}
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground hidden sm:block">
            Residential Access &amp; Visitor System
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {user && (
          <>
            <div className="flex items-center gap-2 text-sm bg-muted/50 pl-1.5 pr-2.5 py-1 rounded-full border">
              <div className="size-6 rounded-full bg-primary/15 text-primary font-bold text-[11px] flex items-center justify-center">
                {initials}
              </div>
              <span className="font-medium text-xs sm:text-sm hidden sm:inline">{user.name}</span>
              <Badge className={`text-[10px] capitalize ${roleColors[user.role] ?? ""}`} variant="outline">
                {user.role}
              </Badge>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => signOut({ callbackUrl: "/login" })}
              title="Sign out"
              className="text-muted-foreground hover:text-destructive h-8 px-2.5 gap-1.5"
            >
              <LogOut className="size-4" />
              <span className="hidden sm:inline text-xs">Sign out</span>
            </Button>
          </>
        )}
      </div>
    </header>
  );
}

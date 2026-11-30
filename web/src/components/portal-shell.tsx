"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Navbar } from "@/components/navbar";
import {
  Home,
  Users,
  Building,
  Shield,
  TrendingUp,
  ShieldAlert,
  Briefcase,
  Camera,
  Car,
  LogIn,
  LogOut,
  FileText,
  Ticket,
  Bell,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP: Record<string, LucideIcon> = {
  home: Home,
  users: Users,
  building: Building,
  shield: Shield,
  "trending-up": TrendingUp,
  "shield-alert": ShieldAlert,
  briefcase: Briefcase,
  camera: Camera,
  car: Car,
  "log-in": LogIn,
  "log-out": LogOut,
  "file-text": FileText,
  ticket: Ticket,
  bell: Bell,
};

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICON_MAP;
  badgeType?: "pending-approvals";
};

export function PortalShell({
  links,
  portalLabel,
  children,
}: {
  links: NavItem[];
  portalLabel: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const hasPendingBadge = links.some((l) => l.badgeType === "pending-approvals");

  const { data: pendingList = [] } = useQuery<unknown[]>({
    queryKey: ["pending-approvals"],
    queryFn: () => fetch("/api/visits/pending").then((r) => r.json()),
    enabled: hasPendingBadge,
    refetchInterval: 5_000,
  });

  const pendingCount = Array.isArray(pendingList) ? pendingList.length : 0;

  return (
    <div className="flex flex-col min-h-screen bg-slate-50/70 dark:bg-background">
      <Navbar />
      <div className="flex flex-1">
        {/* Desktop Sidebar */}
        <aside className="w-56 border-r bg-background hidden md:flex flex-col py-4 px-3 gap-1 shrink-0">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {portalLabel}
          </p>
          {links.map(({ href, label, icon, badgeType }) => {
            const Icon = ICON_MAP[icon] || Home;
            const isActive =
              href === "/admin" || href === "/guard" || href === "/resident"
                ? pathname === href
                : pathname === href || pathname.startsWith(`${href}/`);
            const showBadge = badgeType === "pending-approvals" && pendingCount > 0;

            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm transition-all ${
                  isActive
                    ? "bg-primary/10 text-primary font-semibold shadow-xs"
                    : "font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`size-4 shrink-0 ${isActive ? "text-primary" : ""}`} />
                  <span className="truncate">{label}</span>
                </span>
                {showBadge && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-500 text-white leading-none">
                    {pendingCount}
                  </span>
                )}
              </Link>
            );
          })}
        </aside>

        {/* Mobile Bottom Navigation */}
        <nav className="fixed bottom-0 left-0 right-0 md:hidden border-t bg-background/95 backdrop-blur-md flex items-center overflow-x-auto py-1.5 px-2 z-20 gap-1">
          {links.map(({ href, label, icon, badgeType }) => {
            const Icon = ICON_MAP[icon] || Home;
            const isActive =
              href === "/admin" || href === "/guard" || href === "/resident"
                ? pathname === href
                : pathname === href || pathname.startsWith(`${href}/`);
            const showBadge = badgeType === "pending-approvals" && pendingCount > 0;

            return (
              <Link
                key={href}
                href={href}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] min-w-16 flex-1 py-1 px-1.5 rounded-lg transition-colors ${
                  isActive ? "text-primary font-semibold bg-primary/10" : "text-muted-foreground"
                }`}
              >
                <Icon className="size-4" />
                <span className="truncate max-w-16">{label}</span>
                {showBadge && (
                  <span className="absolute top-0.5 right-2 size-4 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {pendingCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <main className="flex-1 p-4 sm:p-6 pb-24 md:pb-8 min-w-0">{children}</main>
      </div>
    </div>
  );
}

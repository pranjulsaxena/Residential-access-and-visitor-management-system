import { PortalShell, type NavItem } from "@/components/portal-shell";

const links: NavItem[] = [
  { href: "/guard", label: "Dashboard", icon: "home" },
  { href: "/guard/identify", label: "Identify", icon: "camera" },
  { href: "/guard/visitor", label: "New Visitor", icon: "file-text" },
  { href: "/guard/pass", label: "Guest Pass", icon: "ticket" },
  { href: "/guard/plate", label: "Plate Scan", icon: "car" },
  { href: "/guard/entry", label: "Log Entry", icon: "log-in" },
  { href: "/guard/exit", label: "Log Exit", icon: "log-out" },
];

export default function GuardLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalShell links={links} portalLabel="Gate Terminal">
      {children}
    </PortalShell>
  );
}

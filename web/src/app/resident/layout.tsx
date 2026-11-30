import { PortalShell, type NavItem } from "@/components/portal-shell";

const links: NavItem[] = [
  { href: "/resident", label: "Home", icon: "home" },
  { href: "/resident/approvals", label: "Approvals", icon: "bell", badgeType: "pending-approvals" },
  { href: "/resident/passes", label: "Passes", icon: "ticket" },
  { href: "/resident/staff", label: "My Staff", icon: "users" },
  { href: "/resident/vehicles", label: "Vehicles", icon: "car" },
];

export default function ResidentLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalShell links={links} portalLabel="Resident Portal">
      {children}
    </PortalShell>
  );
}

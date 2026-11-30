import { PortalShell, type NavItem } from "@/components/portal-shell";

const links: NavItem[] = [
  { href: "/admin", label: "Overview", icon: "home" },
  { href: "/admin/residents", label: "Residents", icon: "users" },
  { href: "/admin/flats", label: "Flats", icon: "building" },
  { href: "/admin/guards", label: "Guards", icon: "shield" },
  { href: "/admin/staff", label: "Staff", icon: "briefcase" },
  { href: "/admin/entries", label: "Entry Log", icon: "trending-up" },
  { href: "/admin/security", label: "Security", icon: "shield-alert" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalShell links={links} portalLabel="Secretary Console">
      {children}
    </PortalShell>
  );
}

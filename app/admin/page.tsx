import type { Metadata } from "next";
import SiteShell from "../../src/components/chrome/SiteShell";
import AdminRoute from "../../src/components/admin/AdminRoute";

/**
 * The admin portal at a real URL. `/#admin` still works and shows the same
 * thing, but a phone's Home Screen icon needs an address of its own to open,
 * and so does a tapped notification.
 */
export const metadata: Metadata = {
  title: "Portal Admin - CargoGrid",
  robots: { index: false, follow: false },
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "CG Admin", statusBarStyle: "default" },
};

export default function AdminPage() {
  return (
    <SiteShell>
      <AdminRoute />
    </SiteShell>
  );
}

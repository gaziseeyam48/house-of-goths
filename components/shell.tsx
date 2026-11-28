"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Boxes,
  Clock,
  Gem,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Tags,
  Truck,
  Users,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/auth-gate";
import { supabase } from "@/lib/supabase";

const NAV_GROUPS = [
  {
    label: "Operations",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/processing", label: "Processing Queue", icon: PackageCheck },
      { href: "/orders", label: "Orders", icon: ShoppingBag },
      { href: "/preorders", label: "Pre-orders", icon: Clock },
      { href: "/customers", label: "Customers", icon: Users },
    ],
  },
  {
    label: "Catalog & Stock",
    items: [
      { href: "/products", label: "Products", icon: Gem },
      { href: "/categories", label: "Categories", icon: Tags },
      { href: "/inventory", label: "Inventory", icon: Boxes },
      { href: "/purchases", label: "Stock Purchases", icon: Truck },
    ],
  },
  {
    label: "Finance & Admin",
    items: [
      { href: "/expenses", label: "Expenses", icon: Receipt },
      { href: "/reports", label: "Reports", icon: BarChart3 },
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/team", label: "Team", icon: ShieldCheck },
    ],
  },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [staff, setStaff] = useState<{ full_name: string; role: string } | null>(
    null,
  );

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name,role")
        .eq("id", data.user.id)
        .maybeSingle();
      if (profile) {
        setStaff(profile as { full_name: string; role: string });
      }
    });
  }, []);

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  return (
    <AuthGate>
      <div className="shell">
        <aside className="side">
          <div className="side-head">
            <p className="brand">
              House of Goths<small>Business manager</small>
            </p>
            <button
              type="button"
              className="mobile-toggle"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>

          <div className={`nav-scroll ${mobileOpen ? "open" : ""}`}>
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="nav-group-label">{group.label}</div>
                <nav className="nav">
                  {group.items.map(({ href, label, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      className={pathname === href ? "active" : undefined}
                    >
                      <Icon size={16} />
                      <span>{label}</span>
                    </Link>
                  ))}
                </nav>
              </div>
            ))}
          </div>

          <div className={`side-footer ${mobileOpen ? "open" : ""}`}>
            {staff && (
              <div className="user-pill">
                <span className="name">{staff.full_name}</span>
                <span className="badge">{staff.role}</span>
              </div>
            )}
            <button className="logout" type="button" onClick={logout}>
              <LogOut size={15} />
              <span>Log out</span>
            </button>
          </div>
        </aside>
        <main className="main">{children}</main>
      </div>
    </AuthGate>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useHydrated, useMunim } from "@/lib/store";

const NAV = [
  { href: "/", label: "Dashboard", icon: "◧" },
  { href: "/banking", label: "Banking & Import", icon: "🏦" },
  { href: "/review", label: "Review Entries", icon: "⚡" },
  { href: "/daybook", label: "Day Book", icon: "📒" },
  { href: "/ledgers", label: "Ledgers", icon: "🗂" },
  { href: "/compliance", label: "Compliance & Tax", icon: "⚖" },
  { href: "/reports", label: "Reports", icon: "📊" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const [mobileOpen, setMobileOpen] = useState(false);
  const pendingCount = useMunim((s) =>
    s.pending.filter((p) => p.status === "pending").length
  );
  const businessName = useMunim((s) => s.settings.businessName);

  useEffect(() => setMobileOpen(false), [pathname]);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div className="min-h-screen">
      {/* Mobile top bar */}
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          aria-label="Menu"
        >
          ☰
        </button>
        <span className="font-semibold">Munim</span>
      </div>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed left-0 top-0 z-40 flex h-full w-64 flex-col border-r border-slate-200 bg-brand-900 text-white transition-transform lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="border-b border-white/10 px-5 py-5">
          <div className="text-xl font-bold tracking-tight">
            Munim<span className="text-amber-400">.</span>
          </div>
          <div className="mt-1 truncate text-xs text-brand-100/80">
            {hydrated ? businessName : "…"}
          </div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive(item.href)
                  ? "bg-white/15 text-white"
                  : "text-brand-100/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              <span className="w-5 text-center">{item.icon}</span>
              <span className="flex-1">{item.label}</span>
              {item.href === "/review" && hydrated && pendingCount > 0 && (
                <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-brand-900">
                  {pendingCount}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="border-t border-white/10 p-4 text-[11px] leading-relaxed text-brand-100/60">
          Books stored locally in your browser.
          <br />
          FY runs April – March.
        </div>
      </aside>

      <main className="min-h-screen p-4 pb-16 sm:p-6 lg:ml-64 lg:p-8">{children}</main>
    </div>
  );
}

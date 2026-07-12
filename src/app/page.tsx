"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { currentFyStartYear, fmtDate, fmtINR, fyRange } from "@/lib/format";
import { computeBalances, computePnL } from "@/lib/reports";
import { useHydrated, useMunim } from "@/lib/store";

/**
 * Gateway — the Tally-style home screen.
 * Left: company/period info panel. Right: the Gateway menu with highlighted
 * hotkeys; navigate with ↑ ↓ + Enter or press the highlighted letter.
 */

interface MenuItem {
  label: string;
  hotkey: string;
  href: string;
  section?: never;
}
interface MenuSection {
  section: string;
}
type MenuEntry = MenuItem | MenuSection;

const MENU: MenuEntry[] = [
  { section: "Masters" },
  { label: "Create Ledger", hotkey: "C", href: "/ledgers" },
  { label: "CHart of Accounts", hotkey: "H", href: "/ledgers" },
  { section: "Transactions" },
  { label: "Import Bank Statement", hotkey: "I", href: "/banking" },
  { label: "Review Entries", hotkey: "R", href: "/review" },
  { label: "Day Book", hotkey: "D", href: "/daybook" },
  { section: "Utilities" },
  { label: "BaNking", hotkey: "N", href: "/banking" },
  { label: "Compliance & TaX", hotkey: "X", href: "/compliance" },
  { section: "Reports" },
  { label: "Balance Sheet", hotkey: "B", href: "/reports?tab=bs" },
  { label: "Profit & Loss A/c", hotkey: "P", href: "/reports?tab=pnl" },
  { label: "Trial Balance", hotkey: "T", href: "/reports?tab=tb" },
  { label: "GST Summary", hotkey: "G", href: "/reports?tab=gst" },
  { label: "ITR Summary", hotkey: "S", href: "/reports?tab=itr" },
];

const isItem = (e: MenuEntry): e is MenuItem => !("section" in e);

/** Render the label with its hotkey letter highlighted, Tally-style. */
function HotLabel({ label, hotkey }: { label: string; hotkey: string }) {
  const idx = label.indexOf(hotkey); // deliberate case-sensitive match ("CHart" → H)
  const i = idx >= 0 ? idx : label.toUpperCase().indexOf(hotkey);
  if (i < 0) return <>{label}</>;
  return (
    <>
      {label.slice(0, i)}
      <span className="font-bold text-red-600">{label[i]}</span>
      {label.slice(i + 1)}
    </>
  );
}

export default function GatewayPage() {
  const hydrated = useHydrated();
  const router = useRouter();
  const { ledgers, vouchers, pending, settings, updateSettings } = useMunim();
  const [editingName, setEditingName] = useState(false);

  const itemIndexes = useMemo(
    () => MENU.map((e, i) => (isItem(e) ? i : -1)).filter((i) => i >= 0),
    []
  );
  const [selected, setSelected] = useState(itemIndexes[0]);

  const fy = currentFyStartYear();
  const { from, to } = fyRange(fy);
  const pnl = useMemo(() => computePnL(ledgers, vouchers, from, to), [ledgers, vouchers, from, to]);
  const balances = useMemo(() => computeBalances(ledgers, vouchers), [ledgers, vouchers]);
  const cashBank = Array.from(balances.values())
    .filter((b) => b.ledger.isBank || b.ledger.groupId === "grp-cash")
    .reduce((s, b) => s + b.balance, 0);
  const pendingCount = pending.filter((p) => p.status === "pending").length;
  const lastEntry = vouchers.reduce<string | null>(
    (max, v) => (max === null || v.date > max ? v.date : max),
    null
  );

  const todayLabel = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  // Keyboard: ↑/↓ + Enter, or press the highlighted hotkey directly.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const pos = itemIndexes.indexOf(selected);
        const next =
          e.key === "ArrowDown"
            ? itemIndexes[Math.min(pos + 1, itemIndexes.length - 1)]
            : itemIndexes[Math.max(pos - 1, 0)];
        setSelected(next);
      } else if (e.key === "Enter") {
        const entry = MENU[selected];
        if (isItem(entry)) router.push(entry.href);
      } else if (/^[a-zA-Z]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const hit = MENU.find(
          (m): m is MenuItem => isItem(m) && m.hotkey === e.key.toUpperCase()
        );
        if (hit) router.push(hit.href);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, itemIndexes, router]);

  if (!hydrated) return <div className="p-8 text-sm text-slate-400">Loading your books…</div>;

  return (
    <div className="min-h-[80vh]">
      {/* Top strip, Tally-style */}
      <div className="mb-4 flex items-center justify-between rounded-lg bg-brand-800 px-4 py-2 text-white">
        <span className="text-sm font-semibold tracking-wide">
          Gateway of {settings.businessName}
        </span>
        <span className="hidden text-xs text-brand-100/80 sm:block">
          ↑ ↓ move · Enter open · or press a highlighted letter
        </span>
      </div>

      {pendingCount > 0 && (
        <Link
          href="/review"
          className="mb-4 flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm hover:bg-amber-100"
        >
          <span className="font-medium text-amber-900">
            {pendingCount} bank {pendingCount === 1 ? "entry" : "entries"} waiting for review
          </span>
          <span className="font-semibold text-amber-700">
            <HotLabel label="Review" hotkey="R" /> →
          </span>
        </Link>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        {/* LEFT — info panel */}
        <div className="lg:col-span-3">
          <div className="card overflow-hidden">
            <div className="grid grid-cols-2 border-b border-slate-200">
              <div className="p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-brand-600">
                  Current Period
                </div>
                <div className="mt-1 font-semibold">
                  1-Apr-{String(fy % 100).padStart(2, "0")} to 31-Mar-
                  {String((fy + 1) % 100).padStart(2, "0")}
                </div>
              </div>
              <div className="p-4 text-right">
                <div className="text-[11px] font-bold uppercase tracking-wider text-brand-600">
                  Current Date
                </div>
                <div className="mt-1 font-semibold">{todayLabel}</div>
              </div>
            </div>
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-600">
                Name of Company
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-600">
                Date of Last Entry
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              {editingName ? (
                <input
                  className="input w-64"
                  autoFocus
                  defaultValue={settings.businessName}
                  onBlur={(e) => {
                    updateSettings({ businessName: e.target.value.trim() || "My Books" });
                    setEditingName(false);
                  }}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
              ) : (
                <button
                  className="font-bold hover:text-brand-600"
                  title="Click to rename"
                  onClick={() => setEditingName(true)}
                >
                  {settings.businessName} ✎
                </button>
              )}
              <span className="font-semibold">
                {lastEntry ? fmtDate(lastEntry) : "— no entries —"}
              </span>
            </div>
          </div>

          {/* Quick figures */}
          <div className="mt-4 grid grid-cols-3 gap-3">
            <Figure label="Income (FY)" value={fmtINR(pnl.totalIncome)} tone="text-emerald-700" />
            <Figure label="Expenses (FY)" value={fmtINR(pnl.totalExpense)} tone="text-rose-600" />
            <Figure label="Cash & Bank" value={fmtINR(cashBank)} tone="text-brand-700" />
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-400">
            Books follow the Indian financial year (April–March) and double-entry vouchers
            (receipt / payment / contra / journal). GST 2.0 slabs, e-way bill rules and the
            Income-tax Act 2025 are on the Compliance &amp; Tax screen.
          </p>
        </div>

        {/* RIGHT — Gateway menu */}
        <div className="lg:col-span-2">
          <div className="overflow-hidden rounded-xl border border-slate-300 shadow-sm">
            <div className="bg-brand-700 px-4 py-2 text-center text-sm font-bold text-white">
              Gateway of {settings.businessName}
            </div>
            <div className="bg-brand-50 px-2 py-3">
              {MENU.map((entry, i) =>
                "section" in entry ? (
                  <div
                    key={`s-${entry.section}`}
                    className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-brand-500 first:pt-1"
                  >
                    {entry.section}
                  </div>
                ) : (
                  <Link
                    key={`${entry.href}-${entry.label}`}
                    href={entry.href}
                    onMouseEnter={() => setSelected(i)}
                    className={`block rounded px-3 py-1.5 text-sm font-medium text-brand-900 ${
                      selected === i ? "bg-amber-300" : "hover:bg-amber-100"
                    }`}
                  >
                    <HotLabel label={entry.label} hotkey={entry.hotkey} />
                  </Link>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Figure({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="card px-4 py-3">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`mt-1 truncate text-lg font-bold ${tone}`}>{value}</div>
    </div>
  );
}

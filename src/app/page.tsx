"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/ui";
import {
  currentFyStartYear,
  fmtDate,
  fmtINR,
  fmtINRCompact,
  fyLabel,
  fyRange,
  fyStartYear,
} from "@/lib/format";
import { computeBalances, computePnL, monthlySeries } from "@/lib/reports";
import { useHydrated, useMunim } from "@/lib/store";

export default function DashboardPage() {
  const hydrated = useHydrated();
  const { ledgers, vouchers, pending, settings, updateSettings } = useMunim();
  const [editingName, setEditingName] = useState(false);

  const fyYears = useMemo(() => {
    const years = new Set<number>([currentFyStartYear()]);
    vouchers.forEach((v) => years.add(fyStartYear(v.date)));
    return Array.from(years).sort((a, b) => b - a);
  }, [vouchers]);
  const [fy, setFy] = useState(currentFyStartYear());

  const { from, to } = fyRange(fy);
  const pnl = useMemo(() => computePnL(ledgers, vouchers, from, to), [ledgers, vouchers, from, to]);
  const balances = useMemo(() => computeBalances(ledgers, vouchers), [ledgers, vouchers]);
  const series = useMemo(() => monthlySeries(ledgers, vouchers, fy), [ledgers, vouchers, fy]);

  const bankLedgers = ledgers.filter((l) => l.isBank);
  const cashBank = Array.from(balances.values())
    .filter((b) => b.ledger.isBank || b.ledger.groupId === "grp-cash")
    .reduce((sum, b) => sum + b.balance, 0);
  const pendingCount = pending.filter((p) => p.status === "pending").length;
  const recent = [...vouchers].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  const ledgerName = (id: string) => ledgers.find((l) => l.id === id)?.name ?? "—";

  const maxBar = Math.max(1, ...series.map((p) => Math.max(p.income, p.expense)));

  if (!hydrated) return <div className="p-8 text-sm text-slate-400">Loading your books…</div>;

  return (
    <div>
      <PageHeader
        title={
          editingName ? "" : settings.businessName
        }
        subtitle="Your books at a glance"
        actions={
          <>
            {editingName ? (
              <input
                className="input w-64"
                autoFocus
                defaultValue={settings.businessName}
                onBlur={(e) => {
                  updateSettings({ businessName: e.target.value.trim() || "My Books" });
                  setEditingName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
              />
            ) : (
              <button className="btn-secondary" onClick={() => setEditingName(true)}>
                ✎ Rename
              </button>
            )}
            <select className="input w-36" value={fy} onChange={(e) => setFy(+e.target.value)}>
              {fyYears.map((y) => (
                <option key={y} value={y}>
                  {fyLabel(y)}
                </option>
              ))}
            </select>
          </>
        }
      />

      {pendingCount > 0 && (
        <Link
          href="/review"
          className="mb-6 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 transition-colors hover:bg-amber-100"
        >
          <div>
            <div className="font-semibold text-amber-900">
              {pendingCount} bank {pendingCount === 1 ? "entry" : "entries"} waiting for review
            </div>
            <div className="text-sm text-amber-700">
              Most already have a suggested ledger — accept them in a few keystrokes.
            </div>
          </div>
          <span className="btn-primary">Review now →</span>
        </Link>
      )}

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={`Income · ${fyLabel(fy)}`} value={fmtINR(pnl.totalIncome)} tone="green" />
        <StatCard label={`Expenses · ${fyLabel(fy)}`} value={fmtINR(pnl.totalExpense)} tone="red" />
        <StatCard
          label={`Net ${pnl.netProfit >= 0 ? "Surplus" : "Deficit"} · ${fyLabel(fy)}`}
          value={fmtINR(Math.abs(pnl.netProfit))}
          tone={pnl.netProfit >= 0 ? "green" : "red"}
        />
        <StatCard label="Cash & Bank (today)" value={fmtINR(cashBank)} tone="blue" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Monthly chart */}
        <div className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Income vs Expenses · {fyLabel(fy)}</h2>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Income
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" /> Expenses
              </span>
            </div>
          </div>
          <div className="flex h-48 items-end gap-2">
            {series.map((p) => (
              <div key={p.month} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-40 w-full items-end justify-center gap-1">
                  <div
                    className="w-1/3 rounded-t bg-emerald-500/90"
                    style={{ height: `${(p.income / maxBar) * 100}%` }}
                    title={`Income ${fmtINRCompact(p.income)}`}
                  />
                  <div
                    className="w-1/3 rounded-t bg-rose-400/90"
                    style={{ height: `${(p.expense / maxBar) * 100}%` }}
                    title={`Expenses ${fmtINRCompact(p.expense)}`}
                  />
                </div>
                <span className="text-[10px] text-slate-400">{p.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Bank accounts */}
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Bank Accounts</h2>
            <Link href="/banking" className="text-sm font-medium text-brand-600 hover:underline">
              Manage →
            </Link>
          </div>
          {bankLedgers.length === 0 ? (
            <div className="text-sm text-slate-500">
              No bank account yet.{" "}
              <Link href="/banking" className="font-medium text-brand-600 hover:underline">
                Add one and upload a statement
              </Link>{" "}
              to get started in under a minute.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {bankLedgers.map((l) => (
                <li key={l.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="text-sm font-medium">{l.name}</div>
                    <div className="text-xs text-slate-400">
                      {l.bankName}
                      {l.accountNumber ? ` · ••${l.accountNumber.slice(-4)}` : ""}
                    </div>
                  </div>
                  <div className="text-sm font-semibold">
                    {fmtINR(balances.get(l.id)?.balance ?? 0)}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <h2 className="mb-3 mt-6 font-semibold">Quick actions</h2>
          <div className="grid gap-2">
            <Link href="/banking" className="btn-secondary justify-start">
              ⬆ Upload bank statement
            </Link>
            <Link href="/daybook" className="btn-secondary justify-start">
              ＋ Manual voucher entry
            </Link>
            <Link href="/reports" className="btn-secondary justify-start">
              📊 Trial Balance & P&L
            </Link>
          </div>
        </div>
      </div>

      {/* Recent vouchers */}
      <div className="card mt-6 overflow-x-auto p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Recent entries</h2>
          <Link href="/daybook" className="text-sm font-medium text-brand-600 hover:underline">
            Day Book →
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-slate-500">
            Nothing posted yet. Upload a bank statement — entries you accept in Review will show
            up here and flow into every report automatically.
          </p>
        ) : (
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="th">Date</th>
                <th className="th">Type</th>
                <th className="th">Debit</th>
                <th className="th">Credit</th>
                <th className="th text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((v) => (
                <tr key={v.id} className="border-b border-slate-50">
                  <td className="td whitespace-nowrap">{fmtDate(v.date)}</td>
                  <td className="td capitalize">{v.type}</td>
                  <td className="td">{ledgerName(v.drLedgerId)}</td>
                  <td className="td">{ledgerName(v.crLedgerId)}</td>
                  <td className="td text-right font-medium">{fmtINR(v.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "green" | "red" | "blue";
}) {
  const tones = {
    green: "border-l-emerald-500",
    red: "border-l-rose-400",
    blue: "border-l-brand-500",
  } as const;
  return (
    <div className={`card border-l-4 p-5 ${tones[tone]}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-2 text-2xl font-bold tracking-tight">{value}</div>
    </div>
  );
}

"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { groupById } from "@/lib/chartOfAccounts";
import {
  currentFyStartYear,
  downloadCSV,
  fmtINR,
  fyLabel,
  fyRange,
  fyStartYear,
} from "@/lib/format";
import { computeBalanceSheet, computeBalances, computePnL } from "@/lib/reports";
import { useHydrated, useMunim } from "@/lib/store";

const TABS = ["Trial Balance", "Profit & Loss", "Balance Sheet", "GST Summary", "ITR Summary"] as const;
type Tab = (typeof TABS)[number];

/** Deep-link keys used by the Gateway menu: /reports?tab=tb|pnl|bs|gst|itr */
const TAB_KEYS: Record<string, Tab> = {
  tb: "Trial Balance",
  pnl: "Profit & Loss",
  bs: "Balance Sheet",
  gst: "GST Summary",
  itr: "ITR Summary",
};

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-400">Loading…</div>}>
      <ReportsInner />
    </Suspense>
  );
}

function ReportsInner() {
  const hydrated = useHydrated();
  const params = useSearchParams();
  const { ledgers, vouchers, settings } = useMunim();
  const [tab, setTab] = useState<Tab>(TAB_KEYS[params.get("tab") ?? ""] ?? "Trial Balance");

  const fyYears = useMemo(() => {
    const years = new Set<number>([currentFyStartYear()]);
    vouchers.forEach((v) => years.add(fyStartYear(v.date)));
    return Array.from(years).sort((a, b) => b - a);
  }, [vouchers]);
  const [fy, setFy] = useState(currentFyStartYear());
  const { from, to } = fyRange(fy);

  if (!hydrated) return <div className="p-8 text-sm text-slate-400">Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle={`${settings.businessName} · ${fyLabel(fy)} (1 Apr – 31 Mar)`}
        actions={
          <select className="input w-36" value={fy} onChange={(e) => setFy(+e.target.value)}>
            {fyYears.map((y) => (
              <option key={y} value={y}>
                {fyLabel(y)}
              </option>
            ))}
          </select>
        }
      />

      <div className="mb-5 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              tab === t ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Trial Balance" && <TrialBalance from={from} to={to} />}
      {tab === "Profit & Loss" && <ProfitLoss from={from} to={to} fy={fy} />}
      {tab === "Balance Sheet" && <BalanceSheetView to={to} fy={fy} />}
      {tab === "GST Summary" && <GstSummary from={from} to={to} fy={fy} />}
      {tab === "ITR Summary" && <ItrSummary from={from} to={to} fy={fy} />}
    </div>
  );
}

function ReportCard({
  title,
  onExport,
  children,
}: {
  title: string;
  onExport?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="card overflow-x-auto p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        {onExport && (
          <button className="btn-secondary" onClick={onExport}>
            ⬇ Export CSV
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

// ------------------------------------------------------- Trial Balance

function TrialBalance({ from, to }: { from: string; to: string }) {
  const { ledgers, vouchers } = useMunim();
  const rows = useMemo(() => {
    const balances = computeBalances(ledgers, vouchers, { to, includeOpening: true });
    return Array.from(balances.values())
      .filter((b) => Math.abs(b.balance) > 0.004)
      .sort((a, b) => a.group.name.localeCompare(b.group.name) || a.ledger.name.localeCompare(b.ledger.name));
  }, [ledgers, vouchers, to]);

  const totalDr = rows.reduce((s, r) => s + Math.max(0, r.balance), 0);
  const totalCr = rows.reduce((s, r) => s + Math.max(0, -r.balance), 0);
  void from;

  return (
    <ReportCard
      title={`Trial Balance as on ${to}`}
      onExport={() =>
        downloadCSV("trial-balance.csv", [
          ["Ledger", "Group", "Debit", "Credit"],
          ...rows.map((r) => [
            r.ledger.name,
            r.group.name,
            r.balance > 0 ? r.balance.toFixed(2) : "",
            r.balance < 0 ? (-r.balance).toFixed(2) : "",
          ]),
          ["Total", "", totalDr.toFixed(2), totalCr.toFixed(2)],
        ])
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No balances yet — post some entries first.</p>
      ) : (
        <table className="w-full min-w-[560px]">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="th">Ledger</th>
              <th className="th">Group</th>
              <th className="th text-right">Debit</th>
              <th className="th text-right">Credit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.ledger.id} className="border-b border-slate-50">
                <td className="td font-medium">{r.ledger.name}</td>
                <td className="td text-slate-500">{r.group.name}</td>
                <td className="td text-right">{r.balance > 0 ? fmtINR(r.balance) : ""}</td>
                <td className="td text-right">{r.balance < 0 ? fmtINR(-r.balance) : ""}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-slate-300 font-semibold">
              <td className="td" colSpan={2}>
                Total
              </td>
              <td className="td text-right">{fmtINR(totalDr)}</td>
              <td className="td text-right">{fmtINR(totalCr)}</td>
            </tr>
          </tbody>
        </table>
      )}
    </ReportCard>
  );
}

// ------------------------------------------------------ Profit & Loss

function ProfitLoss({ from, to, fy }: { from: string; to: string; fy: number }) {
  const { ledgers, vouchers } = useMunim();
  const pnl = useMemo(() => computePnL(ledgers, vouchers, from, to), [ledgers, vouchers, from, to]);

  return (
    <ReportCard
      title={`Profit & Loss · ${fyLabel(fy)}`}
      onExport={() =>
        downloadCSV(`pnl-${fyLabel(fy)}.csv`, [
          ["Section", "Ledger", "Amount"],
          ...pnl.incomeRows.map((r) => ["Income", r.ledger.name, r.amount.toFixed(2)]),
          ["Income", "Total Income", pnl.totalIncome.toFixed(2)],
          ...pnl.expenseRows.map((r) => ["Expenses", r.ledger.name, r.amount.toFixed(2)]),
          ["Expenses", "Total Expenses", pnl.totalExpense.toFixed(2)],
          ["", "Net Profit", pnl.netProfit.toFixed(2)],
        ])
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold text-emerald-700">Income</h3>
          <PnlTable rows={pnl.incomeRows} total={pnl.totalIncome} totalLabel="Total Income" />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-rose-600">Expenses</h3>
          <PnlTable rows={pnl.expenseRows} total={pnl.totalExpense} totalLabel="Total Expenses" />
        </div>
      </div>
      <div
        className={`mt-6 rounded-xl px-5 py-4 text-lg font-bold ${
          pnl.netProfit >= 0 ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"
        }`}
      >
        Net {pnl.netProfit >= 0 ? "Profit" : "Loss"}: {fmtINR(Math.abs(pnl.netProfit))}
      </div>
    </ReportCard>
  );
}

function PnlTable({
  rows,
  total,
  totalLabel,
}: {
  rows: { ledger: { id: string; name: string }; amount: number }[];
  total: number;
  totalLabel: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-slate-400">No entries this year.</p>;
  return (
    <table className="w-full">
      <tbody>
        {rows.map((r) => (
          <tr key={r.ledger.id} className="border-b border-slate-50">
            <td className="td">{r.ledger.name}</td>
            <td className="td text-right">{fmtINR(r.amount)}</td>
          </tr>
        ))}
        <tr className="font-semibold">
          <td className="td">{totalLabel}</td>
          <td className="td text-right">{fmtINR(total)}</td>
        </tr>
      </tbody>
    </table>
  );
}

// ------------------------------------------------------ Balance Sheet

function BalanceSheetView({ to, fy }: { to: string; fy: number }) {
  const { ledgers, vouchers } = useMunim();
  const bs = useMemo(() => computeBalanceSheet(ledgers, vouchers, to), [ledgers, vouchers, to]);
  const liabTotal = bs.totalLiabilities + bs.accumulatedProfit;

  return (
    <ReportCard
      title={`Balance Sheet as on 31 Mar ${fy + 1}`}
      onExport={() =>
        downloadCSV(`balance-sheet-${fyLabel(fy)}.csv`, [
          ["Side", "Ledger", "Amount"],
          ...bs.liabilityRows.map((r) => ["Liabilities", r.ledger.name, r.amount.toFixed(2)]),
          ["Liabilities", "Profit & Loss A/c (accumulated)", bs.accumulatedProfit.toFixed(2)],
          ...bs.assetRows.map((r) => ["Assets", r.ledger.name, r.amount.toFixed(2)]),
          ["", "Total Assets", bs.totalAssets.toFixed(2)],
          ["", "Total Liabilities", liabTotal.toFixed(2)],
        ])
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">Liabilities</h3>
          <table className="w-full">
            <tbody>
              {bs.liabilityRows.map((r) => (
                <tr key={r.ledger.id} className="border-b border-slate-50">
                  <td className="td">{r.ledger.name}</td>
                  <td className="td text-right">{fmtINR(r.amount)}</td>
                </tr>
              ))}
              <tr className="border-b border-slate-50">
                <td className="td">Profit & Loss A/c</td>
                <td className="td text-right">{fmtINR(bs.accumulatedProfit)}</td>
              </tr>
              <tr className="font-semibold">
                <td className="td">Total</td>
                <td className="td text-right">{fmtINR(liabTotal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">Assets</h3>
          <table className="w-full">
            <tbody>
              {bs.assetRows.map((r) => (
                <tr key={r.ledger.id} className="border-b border-slate-50">
                  <td className="td">{r.ledger.name}</td>
                  <td className="td text-right">{fmtINR(r.amount)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="td">Total</td>
                <td className="td text-right">{fmtINR(bs.totalAssets)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      {Math.abs(bs.totalAssets - liabTotal) > 0.01 && (
        <p className="mt-4 text-xs text-amber-600">
          Difference of {fmtINR(Math.abs(bs.totalAssets - liabTotal))} — usually an opening balance
          entered on only one side. Adjust opening balances in Ledgers.
        </p>
      )}
    </ReportCard>
  );
}

// -------------------------------------------------------- GST Summary

function GstSummary({ from, to, fy }: { from: string; to: string; fy: number }) {
  const { ledgers, vouchers, settings } = useMunim();
  const rows = useMemo(() => {
    const balances = computeBalances(ledgers, vouchers, { from, to, includeOpening: false });
    return Array.from(balances.values())
      .filter((b) => b.group.nature === "income" && (b.ledger.gstRate ?? 0) > 0)
      .map((b) => {
        const gross = -b.balance;
        const rate = b.ledger.gstRate!;
        const taxable = gross / (1 + rate / 100);
        return { ledger: b.ledger, rate, gross, taxable, tax: gross - taxable };
      })
      .filter((r) => Math.abs(r.gross) > 0.004);
  }, [ledgers, vouchers, from, to]);

  const totalTax = rows.reduce((s, r) => s + r.tax, 0);
  const totalTaxable = rows.reduce((s, r) => s + r.taxable, 0);

  return (
    <ReportCard
      title={`GST Summary · ${fyLabel(fy)}${settings.gstin ? ` · GSTIN ${settings.gstin}` : ""}`}
      onExport={() =>
        downloadCSV(`gst-summary-${fyLabel(fy)}.csv`, [
          ["Ledger", "GST Rate %", "Gross Receipts", "Taxable Value", "Output GST"],
          ...rows.map((r) => [
            r.ledger.name,
            r.rate,
            r.gross.toFixed(2),
            r.taxable.toFixed(2),
            r.tax.toFixed(2),
          ]),
          ["Total", "", "", totalTaxable.toFixed(2), totalTax.toFixed(2)],
        ])
      }
    >
      {rows.length === 0 ? (
        <p className="max-w-2xl text-sm text-slate-500">
          No GST-rated income ledgers with activity this year. Open <b>Ledgers</b>, edit your income
          ledger (e.g. “Professional Fees / Sales”) and set its GST rate — receipts will then be
          split into taxable value and output GST here, treating banked amounts as GST-inclusive.
        </p>
      ) : (
        <table className="w-full min-w-[560px]">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="th">Ledger</th>
              <th className="th text-right">Rate</th>
              <th className="th text-right">Gross receipts</th>
              <th className="th text-right">Taxable value</th>
              <th className="th text-right">Output GST</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.ledger.id} className="border-b border-slate-50">
                <td className="td font-medium">{r.ledger.name}</td>
                <td className="td text-right">{r.rate}%</td>
                <td className="td text-right">{fmtINR(r.gross)}</td>
                <td className="td text-right">{fmtINR(r.taxable)}</td>
                <td className="td text-right">{fmtINR(r.tax)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-slate-300 font-semibold">
              <td className="td" colSpan={3}>
                Total
              </td>
              <td className="td text-right">{fmtINR(totalTaxable)}</td>
              <td className="td text-right">{fmtINR(totalTax)}</td>
            </tr>
          </tbody>
        </table>
      )}
      <p className="mt-4 text-xs text-slate-400">
        Indicative summary for GSTR-1/GSTR-3B preparation — verify with your GST practitioner
        before filing.
      </p>
    </ReportCard>
  );
}

// -------------------------------------------------------- ITR Summary

function ItrSummary({ from, to, fy }: { from: string; to: string; fy: number }) {
  const { ledgers, vouchers, settings } = useMunim();
  const pnl = useMemo(() => computePnL(ledgers, vouchers, from, to), [ledgers, vouchers, from, to]);

  const salaryIncome = pnl.incomeRows
    .filter((r) => r.ledger.id === "led-salary-income")
    .reduce((s, r) => s + r.amount, 0);
  const businessIncome = pnl.totalIncome - salaryIncome;
  const groupTotals = useMemo(() => {
    const m = new Map<string, number>();
    pnl.expenseRows.forEach((r) => {
      const g = groupById(r.ledger.groupId)?.name ?? "Other";
      m.set(g, (m.get(g) ?? 0) + r.amount);
    });
    return m;
  }, [pnl]);
  void groupTotals;

  const presumptive = businessIncome * 0.5;

  return (
    <ReportCard
      title={`ITR Working · ${fyLabel(fy)} (AY ${fy + 1}-${String((fy + 2) % 100).padStart(2, "0")})`}
      onExport={() =>
        downloadCSV(`itr-summary-${fyLabel(fy)}.csv`, [
          ["Head", "Ledger", "Amount"],
          ["Salary", "Salary credits received", salaryIncome.toFixed(2)],
          ...pnl.incomeRows
            .filter((r) => r.ledger.id !== "led-salary-income")
            .map((r) => ["Business/Profession — Receipts", r.ledger.name, r.amount.toFixed(2)]),
          ["Business/Profession", "Gross receipts", businessIncome.toFixed(2)],
          ...pnl.expenseRows.map((r) => ["Expenses claimed", r.ledger.name, r.amount.toFixed(2)]),
          ["Expenses claimed", "Total expenses", pnl.totalExpense.toFixed(2)],
          ["", "Net profit as per books", pnl.netProfit.toFixed(2)],
          ["44ADA reference", "50% of gross professional receipts", presumptive.toFixed(2)],
        ])
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryTile label="Salary income (from bank credits)" value={fmtINR(salaryIncome)} />
        <SummaryTile label="Business / profession gross receipts" value={fmtINR(businessIncome)} />
        <SummaryTile label="Net profit as per books" value={fmtINR(pnl.netProfit)} />
      </div>

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">Expenses claimed against income</h3>
      <table className="w-full min-w-[420px]">
        <tbody>
          {pnl.expenseRows.map((r) => (
            <tr key={r.ledger.id} className="border-b border-slate-50">
              <td className="td">{r.ledger.name}</td>
              <td className="td text-right">{fmtINR(r.amount)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="td">Total</td>
            <td className="td text-right">{fmtINR(pnl.totalExpense)}</td>
          </tr>
        </tbody>
      </table>

      {settings.ownerType !== "salaried" && businessIncome > 0 && (
        <div className="mt-6 rounded-xl bg-sky-50 px-5 py-4 text-sm text-sky-900">
          <b>Presumptive taxation pointer:</b> if you're a professional with gross receipts under
          ₹75 lakh, Sec 44ADA lets you declare 50% of receipts ({fmtINR(presumptive)}) as income
          without maintaining detailed expense proofs. Your books show actual net profit of{" "}
          {fmtINR(pnl.netProfit)} — share both numbers with your CA to pick the better option.
        </div>
      )}
      <p className="mt-4 text-xs text-slate-400">
        A working sheet to hand to your CA or use while filing — not tax advice.
      </p>
    </ReportCard>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-4 py-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-bold">{value}</div>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { PageHeader } from "@/components/ui";
import {
  GST_RULES,
  GST_SLABS,
  INCOME_TAX_RULES,
  RULES_AS_OF,
  complianceCalendar,
  evaluateCompliance,
  isValidGSTIN,
  isValidPAN,
} from "@/lib/compliance";
import { currentFyStartYear, fmtDate, fyLabel, todayISO } from "@/lib/format";
import { useHydrated, useMunim } from "@/lib/store";

export default function CompliancePage() {
  const hydrated = useHydrated();
  const { ledgers, vouchers, settings, updateSettings } = useMunim();
  const fy = currentFyStartYear();
  const today = todayISO();

  const checks = useMemo(
    () => evaluateCompliance(ledgers, vouchers, fy, settings.ownerType),
    [ledgers, vouchers, fy, settings.ownerType]
  );

  const deadlines = useMemo(() => {
    const all = complianceCalendar(fy);
    return all.filter((d) => d.date >= today).slice(0, 10);
  }, [fy, today]);

  const [gstin, setGstin] = useState<string | null>(null);
  const [pan, setPan] = useState<string | null>(null);
  const gstinValue = gstin ?? settings.gstin ?? "";
  const panValue = pan ?? settings.pan ?? "";

  if (!hydrated) return <div className="p-8 text-sm text-slate-400">Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Compliance & Tax"
        subtitle={`Indian GST + income-tax rules applied to your books · rules verified as of ${RULES_AS_OF}`}
      />

      {/* Profile */}
      <div className="card mb-6 grid gap-4 p-5 sm:grid-cols-3">
        <div>
          <label className="label">I am a…</label>
          <select
            className="input"
            value={settings.ownerType}
            onChange={(e) =>
              updateSettings({ ownerType: e.target.value as "freelancer" | "salaried" | "business" })
            }
          >
            <option value="freelancer">Freelancer / Professional</option>
            <option value="business">Small business (goods/trading)</option>
            <option value="salaried">Salaried individual</option>
          </select>
        </div>
        <div>
          <label className="label">GSTIN (optional)</label>
          <input
            className="input font-mono uppercase"
            placeholder="22AAAAA0000A1Z5"
            value={gstinValue}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
            onBlur={() => {
              updateSettings({ gstin: gstinValue.trim() || undefined });
              setGstin(null);
            }}
          />
          {gstinValue && !isValidGSTIN(gstinValue) && (
            <p className="mt-1 text-xs text-rose-500">Doesn't look like a valid GSTIN format.</p>
          )}
        </div>
        <div>
          <label className="label">PAN (optional)</label>
          <input
            className="input font-mono uppercase"
            placeholder="ABCDE1234F"
            value={panValue}
            onChange={(e) => setPan(e.target.value.toUpperCase())}
            onBlur={() => {
              updateSettings({ pan: panValue.trim() || undefined });
              setPan(null);
            }}
          />
          {panValue && !isValidPAN(panValue) && (
            <p className="mt-1 text-xs text-rose-500">Doesn't look like a valid PAN format.</p>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Personalized checks */}
        <div className="card p-5 xl:col-span-2">
          <h2 className="mb-1 font-semibold">What applies to you · {fyLabel(fy)}</h2>
          <p className="mb-4 text-xs text-slate-400">
            Computed live from the entries in your books (bank receipts count as digital receipts).
          </p>
          <ul className="space-y-3">
            {checks.map((c, i) => (
              <li key={i} className="flex gap-3 rounded-lg border border-slate-100 p-3">
                <span
                  className={`mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                    c.status === "action"
                      ? "bg-amber-500"
                      : c.status === "ok"
                        ? "bg-emerald-500"
                        : "bg-sky-400"
                  }`}
                />
                <div>
                  <div className="text-sm font-semibold">{c.title}</div>
                  <div className="mt-0.5 text-sm leading-relaxed text-slate-600">{c.detail}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Upcoming deadlines */}
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">Upcoming due dates</h2>
          <ul className="space-y-2.5">
            {deadlines.map((dl, i) => {
              const days = Math.round(
                (new Date(dl.date).getTime() - new Date(today).getTime()) / 86400000
              );
              return (
                <li key={i} className="flex items-start gap-3">
                  <span
                    className={`chip mt-0.5 shrink-0 ${
                      days <= 7 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {fmtDate(dl.date)}
                  </span>
                  <div>
                    <div className="text-sm font-medium">
                      {dl.title}{" "}
                      <span
                        className={`text-[10px] font-semibold uppercase ${
                          dl.regime === "GST" ? "text-brand-600" : "text-violet-600"
                        }`}
                      >
                        {dl.regime}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">{dl.detail}</div>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-xs text-slate-400">
            Standard all-India dates; state-specific and extended dates may differ.
          </p>
        </div>
      </div>

      {/* GST 2.0 slabs */}
      <div className="card mt-6 overflow-x-auto p-5">
        <h2 className="font-semibold">GST rate slabs — GST 2.0</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">{GST_RULES.slabNote}</p>
        <table className="w-full min-w-[560px]">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="th">Rate</th>
              <th className="th">Category</th>
              <th className="th">Typical items</th>
            </tr>
          </thead>
          <tbody>
            {GST_SLABS.map((s) => (
              <tr key={s.rate} className="border-b border-slate-50 align-top">
                <td className="td whitespace-nowrap text-lg font-bold">{s.rate}%</td>
                <td className="td whitespace-nowrap font-medium">{s.label}</td>
                <td className="td text-slate-600">{s.examples}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-slate-400">
          Tip: set the GST rate on your income ledgers (Ledgers → Edit) and the GST Summary report
          will split receipts into taxable value and output tax automatically.
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* E-way bill & e-invoice */}
        <div className="card p-5">
          <h2 className="mb-2 font-semibold">E-way bill & e-invoicing</h2>
          <p className="text-sm leading-relaxed text-slate-600">{GST_RULES.eWayBill.note}</p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-600">
            {GST_RULES.eWayBill.changes.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
            <li>{GST_RULES.eInvoice.note}</li>
          </ul>
        </div>

        {/* GST returns discipline */}
        <div className="card p-5">
          <h2 className="mb-2 font-semibold">GST return rules to know</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
            <li>{GST_RULES.returns.hardLocking}</li>
            <li>{GST_RULES.returns.threeYearBar}</li>
            <li>{GST_RULES.returns.annualReturn}</li>
            <li>{GST_RULES.composition.note}</li>
          </ul>
        </div>
      </div>

      {/* TDS quick reference */}
      <div className="card mt-6 overflow-x-auto p-5">
        <h2 className="mb-3 font-semibold">TDS quick reference (common sections)</h2>
        <table className="w-full min-w-[560px]">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="th">Section</th>
              <th className="th">Payment</th>
              <th className="th">Threshold</th>
            </tr>
          </thead>
          <tbody>
            {INCOME_TAX_RULES.tdsQuickRef.map((t) => (
              <tr key={t.section} className="border-b border-slate-50">
                <td className="td font-mono font-semibold">{t.section}</td>
                <td className="td">{t.what}</td>
                <td className="td whitespace-nowrap">{t.threshold}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-slate-400">
          Thresholds as revised by the Finance Act 2025 (effective 1 April 2025). Individuals/HUF
          deduct TDS only if they were liable to tax audit in the previous year.
        </p>
      </div>

      <p className="mt-6 text-xs leading-relaxed text-slate-400">
        This page summarises rules verified as of {RULES_AS_OF} from the GST Council / CBIC / CBDT
        via major practitioner sources (ClearTax, TaxGuru, official portals). It is guidance for
        planning, not professional tax advice — confirm with your CA before filing.
      </p>
    </div>
  );
}

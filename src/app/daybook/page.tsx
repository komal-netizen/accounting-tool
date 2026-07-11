"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LedgerPicker } from "@/components/LedgerPicker";
import { EmptyState, Modal, PageHeader } from "@/components/ui";
import { downloadCSV, fmtDate, fmtINR, todayISO } from "@/lib/format";
import { useHydrated, useMunim } from "@/lib/store";
import type { VoucherType } from "@/lib/types";

export default function DayBookPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-400">Loading…</div>}>
      <DayBookInner />
    </Suspense>
  );
}

function DayBookInner() {
  const hydrated = useHydrated();
  const params = useSearchParams();
  const { ledgers, vouchers, deleteVoucher } = useMunim();

  const [search, setSearch] = useState("");
  const [type, setType] = useState<string>("all");
  const [ledgerFilter, setLedgerFilter] = useState<string>(params.get("ledger") ?? "all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const ledgerName = (id: string) => ledgers.find((l) => l.id === id)?.name ?? "—";

  const filtered = useMemo(
    () =>
      vouchers
        .filter((v) => type === "all" || v.type === type)
        .filter(
          (v) =>
            ledgerFilter === "all" || v.drLedgerId === ledgerFilter || v.crLedgerId === ledgerFilter
        )
        .filter((v) => !from || v.date >= from)
        .filter((v) => !to || v.date <= to)
        .filter(
          (v) =>
            !search ||
            v.narration.toLowerCase().includes(search.toLowerCase()) ||
            ledgerName(v.drLedgerId).toLowerCase().includes(search.toLowerCase()) ||
            ledgerName(v.crLedgerId).toLowerCase().includes(search.toLowerCase())
        )
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt < b.createdAt ? 1 : -1)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vouchers, type, ledgerFilter, from, to, search, ledgers]
  );

  const exportCsv = () =>
    downloadCSV("daybook.csv", [
      ["Date", "Type", "Debit Ledger", "Credit Ledger", "Amount", "Narration", "Ref"],
      ...filtered.map((v) => [
        v.date,
        v.type,
        ledgerName(v.drLedgerId),
        ledgerName(v.crLedgerId),
        v.amount,
        v.narration,
        v.refNo ?? "",
      ]),
    ]);

  if (!hydrated) return <div className="p-8 text-sm text-slate-400">Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Day Book"
        subtitle="Every voucher in your books — imported and manual."
        actions={
          <>
            <button className="btn-secondary" onClick={exportCsv} disabled={filtered.length === 0}>
              ⬇ Export CSV
            </button>
            <button className="btn-primary" onClick={() => setShowNew(true)}>
              + New voucher
            </button>
          </>
        }
      />

      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <input
          className="input"
          placeholder="Search narration / ledger…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">All types</option>
          <option value="receipt">Receipt</option>
          <option value="payment">Payment</option>
          <option value="contra">Contra</option>
          <option value="journal">Journal</option>
        </select>
        <select
          className="input"
          value={ledgerFilter}
          onChange={(e) => setLedgerFilter(e.target.value)}
        >
          <option value="all">All ledgers</option>
          {[...ledgers]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
        <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No vouchers found"
          hint="Import a bank statement or add a manual voucher to see entries here."
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="th">Date</th>
                <th className="th">Type</th>
                <th className="th">Debit</th>
                <th className="th">Credit</th>
                <th className="th">Narration</th>
                <th className="th text-right">Amount</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 500).map((v) => (
                <tr key={v.id} className="border-b border-slate-50 hover:bg-slate-50/60">
                  <td className="td whitespace-nowrap">{fmtDate(v.date)}</td>
                  <td className="td">
                    <TypeChip type={v.type} />
                  </td>
                  <td className="td">{ledgerName(v.drLedgerId)}</td>
                  <td className="td">{ledgerName(v.crLedgerId)}</td>
                  <td className="td max-w-xs truncate" title={v.narration}>
                    {v.narration}
                  </td>
                  <td className="td whitespace-nowrap text-right font-medium">{fmtINR(v.amount)}</td>
                  <td className="td text-right">
                    <button
                      className="text-xs font-medium text-rose-500 hover:underline"
                      onClick={() => setConfirmDelete(v.id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > 500 && (
            <div className="px-4 py-2 text-center text-xs text-slate-400">
              Showing first 500 of {filtered.length} — narrow the filters or export CSV.
            </div>
          )}
        </div>
      )}

      {showNew && <NewVoucherModal onClose={() => setShowNew(false)} />}

      {confirmDelete && (
        <Modal title="Delete voucher?" onClose={() => setConfirmDelete(null)}>
          <p className="text-sm text-slate-600">
            The voucher will be removed from your books. If it came from a bank import, the bank
            entry goes back to the Review queue so you can re-classify it.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setConfirmDelete(null)}>
              Cancel
            </button>
            <button
              className="btn-danger"
              onClick={() => {
                deleteVoucher(confirmDelete);
                setConfirmDelete(null);
              }}
            >
              Delete voucher
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function TypeChip({ type }: { type: VoucherType }) {
  const map: Record<VoucherType, string> = {
    receipt: "bg-emerald-100 text-emerald-700",
    payment: "bg-rose-100 text-rose-700",
    contra: "bg-sky-100 text-sky-700",
    journal: "bg-slate-100 text-slate-600",
  };
  return <span className={`chip capitalize ${map[type]}`}>{type}</span>;
}

function NewVoucherModal({ onClose }: { onClose: () => void }) {
  const addVoucher = useMunim((s) => s.addVoucher);
  const [type, setType] = useState<VoucherType>("payment");
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState("");
  const [dr, setDr] = useState<string | undefined>();
  const [cr, setCr] = useState<string | undefined>();
  const [narration, setNarration] = useState("");

  const valid = dr && cr && dr !== cr && parseFloat(amount) > 0 && date;

  return (
    <Modal title="New voucher" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Type</label>
            <select className="input" value={type} onChange={(e) => setType(e.target.value as VoucherType)}>
              <option value="receipt">Receipt (money in)</option>
              <option value="payment">Payment (money out)</option>
              <option value="contra">Contra (bank ↔ cash)</option>
              <option value="journal">Journal (adjustment)</option>
            </select>
          </div>
          <div>
            <label className="label">Date</label>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Debit (goes to)</label>
            <LedgerPicker value={dr} onChange={setDr} exclude={cr ? [cr] : []} />
          </div>
          <div>
            <label className="label">Credit (comes from)</label>
            <LedgerPicker value={cr} onChange={setCr} exclude={dr ? [dr] : []} />
          </div>
        </div>
        <div>
          <label className="label">Amount (₹)</label>
          <input
            className="input"
            type="number"
            min="0"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Narration</label>
          <input
            className="input"
            placeholder="e.g. Office rent for July paid to Sharma Properties"
            value={narration}
            onChange={(e) => setNarration(e.target.value)}
          />
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            disabled={!valid}
            onClick={() => {
              addVoucher({
                type,
                date,
                amount: Math.round(parseFloat(amount) * 100) / 100,
                drLedgerId: dr!,
                crLedgerId: cr!,
                narration: narration.trim() || "(manual entry)",
              });
              onClose();
            }}
          >
            Save voucher
          </button>
        </div>
      </div>
    </Modal>
  );
}

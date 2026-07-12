"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Modal, PageHeader } from "@/components/ui";
import { LEDGER_GROUPS } from "@/lib/chartOfAccounts";
import { fmtINR } from "@/lib/format";
import { computeBalances } from "@/lib/reports";
import { useHydrated, useMunim } from "@/lib/store";
import type { Ledger } from "@/lib/types";

export default function LedgersPage() {
  const hydrated = useHydrated();
  const { ledgers, vouchers, addLedger, updateLedger, deleteLedger, resetAll } = useMunim();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Ledger | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const balances = useMemo(() => computeBalances(ledgers, vouchers), [ledgers, vouchers]);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    return LEDGER_GROUPS.map((g) => ({
      group: g,
      items: ledgers
        .filter((l) => l.groupId === g.id)
        .filter((l) => !q || l.name.toLowerCase().includes(q))
        .sort((a, b) => a.name.localeCompare(b.name)),
    })).filter((g) => g.items.length > 0);
  }, [ledgers, search]);

  if (!hydrated) return <div className="p-8 text-sm text-slate-400">Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Ledgers"
        subtitle="Your chart of accounts, grouped Tally-style."
        actions={
          <>
            <input
              className="input w-56"
              placeholder="Search ledgers…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="btn-primary" onClick={() => setCreating(true)}>
              + New ledger
            </button>
          </>
        }
      />

      {error && (
        <div className="mb-4 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}{" "}
          <button className="font-medium underline" onClick={() => setError(null)}>
            dismiss
          </button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {grouped.map(({ group, items }) => (
          <div key={group.id} className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5">
              <h2 className="text-sm font-semibold text-slate-700">{group.name}</h2>
              <span className="text-xs uppercase tracking-wide text-slate-400">{group.nature}</span>
            </div>
            <ul className="divide-y divide-slate-50">
              {items.map((l) => {
                const b = balances.get(l.id);
                const bal = b?.balance ?? 0;
                const side = bal >= 0 ? "Dr" : "Cr";
                return (
                  <li key={l.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={`/daybook?ledger=${l.id}`}
                        className="truncate text-sm font-medium text-slate-800 hover:text-brand-600 hover:underline"
                        title="View entries in Day Book"
                      >
                        {l.name}
                      </Link>
                      <div className="text-xs text-slate-400">
                        {l.isBank && l.bankName ? `${l.bankName} · ` : ""}
                        {typeof l.gstRate === "number" ? `GST ${l.gstRate}% · ` : ""}
                        Dr {fmtINR(b?.debitTotal ?? 0)} / Cr {fmtINR(b?.creditTotal ?? 0)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`text-sm font-semibold ${
                          Math.abs(bal) < 0.005
                            ? "text-slate-400"
                            : bal >= 0
                              ? "text-slate-800"
                              : "text-slate-800"
                        }`}
                      >
                        {fmtINR(Math.abs(bal))} <span className="text-xs text-slate-400">{side}</span>
                      </span>
                      <button
                        className="text-xs font-medium text-brand-600 hover:underline"
                        onClick={() => setEditing(l)}
                      >
                        Edit
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="mt-10 border-t border-slate-200 pt-4">
        <button className="text-xs text-rose-500 hover:underline" onClick={() => setConfirmReset(true)}>
          Reset all data (erase books)
        </button>
      </div>

      {(creating || editing) && (
        <LedgerModal
          ledger={editing ?? undefined}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={(values) => {
            if (editing) updateLedger(editing.id, values);
            else addLedger({ openingBalance: 0, ...values } as Omit<Ledger, "id" | "createdAt">);
            setCreating(false);
            setEditing(null);
          }}
          onDelete={
            editing && !editing.isSystem
              ? () => {
                  const res = deleteLedger(editing.id);
                  if (!res.ok) setError(res.reason ?? "Could not delete ledger.");
                  setEditing(null);
                }
              : undefined
          }
        />
      )}

      {confirmReset && (
        <Modal title="Erase all books?" onClose={() => setConfirmReset(false)}>
          <p className="text-sm text-slate-600">
            This permanently deletes every ledger, voucher, import and learned rule stored in this
            browser. There is no undo.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
            <button
              className="btn-danger"
              onClick={() => {
                resetAll();
                setConfirmReset(false);
              }}
            >
              Erase everything
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function LedgerModal({
  ledger,
  onClose,
  onSave,
  onDelete,
}: {
  ledger?: Ledger;
  onClose: () => void;
  onSave: (v: Partial<Ledger> & { name: string; groupId: string }) => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(ledger?.name ?? "");
  const [groupId, setGroupId] = useState(ledger?.groupId ?? "grp-indirect-expense");
  const [opening, setOpening] = useState(
    ledger ? String(ledger.openingBalance || "") : ""
  );
  const [gstRate, setGstRate] = useState(
    ledger?.gstRate != null ? String(ledger.gstRate) : ""
  );

  return (
    <Modal title={ledger ? `Edit — ${ledger.name}` : "New ledger"} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <label className="label">Name *</label>
          <input className="input" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label">Group</label>
          <select
            className="input"
            value={groupId}
            disabled={!!ledger?.isBank}
            onChange={(e) => setGroupId(e.target.value)}
          >
            {LEDGER_GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.nature})
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Opening balance (₹)</label>
            <input
              className="input"
              type="number"
              placeholder="0"
              value={opening}
              onChange={(e) => setOpening(e.target.value)}
            />
            <p className="mt-1 text-xs text-slate-400">Positive = debit, negative = credit.</p>
          </div>
          <div>
            <label className="label">GST rate % (optional)</label>
            <input
              className="input"
              type="number"
              placeholder="e.g. 18"
              value={gstRate}
              onChange={(e) => setGstRate(e.target.value)}
            />
            <p className="mt-1 text-xs text-slate-400">
              GST 2.0 slabs: 0, 5, 18 or 40. Powers the GST Summary report.
            </p>
          </div>
        </div>
        <div className="flex justify-between gap-2">
          {onDelete ? (
            <button className="btn-danger" onClick={onDelete}>
              Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={!name.trim()}
              onClick={() =>
                onSave({
                  name: name.trim(),
                  groupId,
                  openingBalance: parseFloat(opening) || 0,
                  gstRate: gstRate === "" ? undefined : parseFloat(gstRate) || 0,
                })
              }
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

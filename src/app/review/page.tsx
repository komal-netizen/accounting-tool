"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LedgerPicker } from "@/components/LedgerPicker";
import { EmptyState, PageHeader } from "@/components/ui";
import { fmtDate, fmtINR } from "@/lib/format";
import { useHydrated, useMunim } from "@/lib/store";
import type { PendingTxn } from "@/lib/types";

type Mode = "focus" | "bulk";

export default function ReviewPage() {
  const hydrated = useHydrated();
  const {
    ledgers,
    pending,
    postPending,
    postMany,
    skipPending,
    restorePending,
    setSuggestion,
  } = useMunim();

  const [mode, setMode] = useState<Mode>("focus");
  const [bankFilter, setBankFilter] = useState<string>("all");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const bankLedgers = ledgers.filter((l) => l.isBank);
  const queue = useMemo(
    () =>
      pending
        .filter((p) => p.status === "pending")
        .filter((p) => bankFilter === "all" || p.bankLedgerId === bankFilter)
        .sort((a, b) => (a.date < b.date ? -1 : 1)),
    [pending, bankFilter]
  );
  const skipped = pending.filter((p) => p.status === "skipped");
  const postedCount = pending.filter((p) => p.status === "posted").length;

  const ledgerName = (id?: string) => ledgers.find((l) => l.id === id)?.name;

  // ---- AI assist for unmatched rows ------------------------------------
  const unmatched = queue.filter((p) => !p.suggestedLedgerId);
  async function runAiAssist() {
    if (unmatched.length === 0) return;
    setAiBusy(true);
    setAiNote(null);
    try {
      const res = await fetch("/api/categorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: unmatched.slice(0, 60).map((p) => ({
            id: p.id,
            narration: p.narration,
            direction: p.direction,
            amount: p.amount,
          })),
          ledgers: ledgers
            .filter((l) => !l.isBank)
            .map((l) => ({ id: l.id, name: l.name })),
        }),
      });
      if (res.status === 204) {
        setAiNote(
          "AI assist is off — set ANTHROPIC_API_KEY on the server to enable it. Everything else works without it."
        );
        return;
      }
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data: { suggestions: { id: string; ledgerId: string }[] } = await res.json();
      let applied = 0;
      for (const s of data.suggestions ?? []) {
        if (ledgers.some((l) => l.id === s.ledgerId)) {
          setSuggestion(s.id, s.ledgerId, "ai", 0.7);
          applied++;
        }
      }
      setAiNote(`AI suggested ledgers for ${applied} entries — please review before accepting.`);
    } catch (e) {
      setAiNote(`AI assist failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setAiBusy(false);
    }
  }

  if (!hydrated) return <div className="p-8 text-sm text-slate-400">Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Review Entries"
        subtitle={`${queue.length} to review · ${postedCount} posted${
          skipped.length ? ` · ${skipped.length} skipped` : ""
        }`}
        actions={
          <>
            {bankLedgers.length > 1 && (
              <select
                className="input w-48"
                value={bankFilter}
                onChange={(e) => setBankFilter(e.target.value)}
              >
                <option value="all">All bank accounts</option>
                {bankLedgers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
            {unmatched.length > 0 && (
              <button className="btn-secondary" onClick={runAiAssist} disabled={aiBusy}>
                {aiBusy ? "Thinking…" : `✨ AI assist (${unmatched.length} unmatched)`}
              </button>
            )}
            <div className="flex overflow-hidden rounded-lg border border-slate-300">
              {(["focus", "bulk"] as Mode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`px-4 py-2 text-sm font-medium capitalize ${
                    mode === m ? "bg-brand-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {m === "focus" ? "⚡ Focus" : "▤ Bulk"}
                </button>
              ))}
            </div>
          </>
        }
      />

      {aiNote && (
        <div className="mb-4 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-600">
          {aiNote}
        </div>
      )}

      {queue.length === 0 ? (
        <EmptyState
          title="All caught up 🎉"
          hint={
            postedCount > 0
              ? "Every imported entry is in your books. Check the Day Book or Reports."
              : "Upload a bank statement on the Banking page to start reviewing entries."
          }
          action={
            <Link href={postedCount > 0 ? "/daybook" : "/banking"} className="btn-primary">
              {postedCount > 0 ? "Open Day Book" : "Go to Banking"}
            </Link>
          }
        />
      ) : mode === "focus" ? (
        <FocusMode
          queue={queue}
          ledgerName={ledgerName}
          onAccept={(p, ledgerId) => postPending(p.id, ledgerId)}
          onSkip={(p) => skipPending(p.id)}
        />
      ) : (
        <BulkMode queue={queue} ledgerName={ledgerName} postMany={postMany} />
      )}

      {skipped.length > 0 && (
        <div className="card mt-6 p-5">
          <h2 className="mb-2 font-semibold">Skipped ({skipped.length})</h2>
          <ul className="divide-y divide-slate-100">
            {skipped.slice(0, 20).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate text-slate-600" title={p.narration}>
                  {fmtDate(p.date)} · {p.narration}
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className={p.direction === "credit" ? "text-emerald-600" : "text-rose-500"}>
                    {p.direction === "credit" ? "+" : "−"}
                    {fmtINR(p.amount)}
                  </span>
                  <button
                    className="font-medium text-brand-600 hover:underline"
                    onClick={() => restorePending(p.id)}
                  >
                    Restore
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------------------- Focus

function FocusMode({
  queue,
  ledgerName,
  onAccept,
  onSkip,
}: {
  queue: PendingTxn[];
  ledgerName: (id?: string) => string | undefined;
  onAccept: (p: PendingTxn, ledgerId: string) => void;
  onSkip: (p: PendingTxn) => void;
}) {
  const current = queue[0];
  const [override, setOverride] = useState<string | undefined>(undefined);
  const [pickerOpen, setPickerOpen] = useState(false);
  const total = queue.length;

  // Reset the override whenever the entry changes.
  useEffect(() => {
    setOverride(undefined);
    setPickerOpen(false);
  }, [current?.id]);

  const chosen = override ?? current?.suggestedLedgerId;

  const accept = useCallback(() => {
    if (current && chosen) onAccept(current, chosen);
  }, [current, chosen, onAccept]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA")
        return;
      if (e.key === "Enter" || e.key.toLowerCase() === "a") {
        e.preventDefault();
        accept();
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (current) onSkip(current);
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        setPickerOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [accept, current, onSkip]);

  if (!current) return null;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex items-center justify-between text-sm text-slate-500">
        <span>
          Entry <b>1</b> of <b>{total}</b>
        </span>
        <span className="hidden gap-3 sm:flex">
          <Kbd k="Enter">accept</Kbd>
          <Kbd k="L">change ledger</Kbd>
          <Kbd k="S">skip</Kbd>
        </span>
      </div>

      <div className="card p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {fmtDate(current.date)}
              {current.refNo ? ` · Ref ${current.refNo}` : ""}
            </div>
            <div className="mt-1 font-medium leading-snug text-slate-800">{current.narration}</div>
            {current.payee && (
              <div className="mt-1 text-sm text-slate-500">
                Party: <span className="font-medium capitalize">{current.payee}</span>
              </div>
            )}
          </div>
          <div
            className={`shrink-0 text-2xl font-bold ${
              current.direction === "credit" ? "text-emerald-600" : "text-rose-500"
            }`}
          >
            {current.direction === "credit" ? "+" : "−"}
            {fmtINR(current.amount)}
          </div>
        </div>

        <div className="mt-6 rounded-xl bg-slate-50 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="label mb-0">
              {current.direction === "credit" ? "Money received — credit to" : "Money spent — debit to"}
            </span>
            {chosen && !override && current.suggestSource && (
              <SuggestBadge source={current.suggestSource} />
            )}
          </div>
          {pickerOpen || !chosen ? (
            <LedgerPicker
              value={chosen}
              autoFocus={pickerOpen}
              exclude={[current.bankLedgerId]}
              onChange={(id) => {
                setOverride(id);
                setPickerOpen(false);
              }}
            />
          ) : (
            <button
              className="flex w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 text-left"
              onClick={() => setPickerOpen(true)}
            >
              <span className="font-medium">{ledgerName(chosen)}</span>
              <span className="text-sm text-brand-600">change (L)</span>
            </button>
          )}
        </div>

        <div className="mt-5 flex gap-2">
          <button className="btn-primary flex-1 py-3 text-base" disabled={!chosen} onClick={accept}>
            ✓ Accept & next
          </button>
          <button className="btn-secondary" onClick={() => onSkip(current)}>
            Skip
          </button>
        </div>
        {!chosen && (
          <p className="mt-2 text-center text-xs text-slate-400">
            No confident match — pick a ledger once and it will be remembered for this party.
          </p>
        )}
      </div>
    </div>
  );
}

function Kbd({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1">
      <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
        {k}
      </kbd>
      <span>{children}</span>
    </span>
  );
}

function SuggestBadge({ source }: { source: "memory" | "rule" | "ai" }) {
  const map = {
    memory: ["remembered from your past entries", "bg-violet-100 text-violet-700"],
    rule: ["auto-matched", "bg-emerald-100 text-emerald-700"],
    ai: ["AI suggested", "bg-sky-100 text-sky-700"],
  } as const;
  const [text, cls] = map[source];
  return <span className={`chip ${cls}`}>{text}</span>;
}

// ---------------------------------------------------------------- Bulk

function BulkMode({
  queue,
  ledgerName,
  postMany,
}: {
  queue: PendingTxn[];
  ledgerName: (id?: string) => string | undefined;
  postMany: (items: { pendingId: string; ledgerId: string }[]) => number;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [groupOverrides, setGroupOverrides] = useState<Record<string, string>>({});

  // Group by suggested ledger (unmatched entries grouped separately by payee).
  const groups = useMemo(() => {
    const m = new Map<string, PendingTxn[]>();
    for (const p of queue) {
      const key = p.suggestedLedgerId ?? `unmatched:${p.payee ?? p.narration.slice(0, 24)}`;
      const arr = m.get(key) ?? [];
      arr.push(p);
      m.set(key, arr);
    }
    return Array.from(m.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [queue]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleGroup = (txns: PendingTxn[], on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      txns.forEach((t) => (on ? next.add(t.id) : next.delete(t.id)));
      return next;
    });

  const effectiveLedger = (groupKey: string, p: PendingTxn) =>
    groupOverrides[groupKey] ?? p.suggestedLedgerId;

  const postSelected = () => {
    const items: { pendingId: string; ledgerId: string }[] = [];
    for (const [key, txns] of groups) {
      for (const p of txns) {
        if (!selected.has(p.id)) continue;
        const lid = effectiveLedger(key, p);
        if (lid) items.push({ pendingId: p.id, ledgerId: lid });
      }
    }
    const n = postMany(items);
    if (n > 0) setSelected(new Set());
  };

  const acceptAllSuggested = () => {
    const items = queue
      .filter((p) => p.suggestedLedgerId)
      .map((p) => ({ pendingId: p.id, ledgerId: p.suggestedLedgerId! }));
    postMany(items);
  };

  const selectedPostable = Array.from(selected).filter((id) => {
    for (const [key, txns] of groups) {
      const p = txns.find((t) => t.id === id);
      if (p) return !!effectiveLedger(key, p);
    }
    return false;
  }).length;

  const suggestedCount = queue.filter((p) => p.suggestedLedgerId).length;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={selectedPostable === 0} onClick={postSelected}>
          Post {selectedPostable > 0 ? `${selectedPostable} selected` : "selected"}
        </button>
        <button className="btn-secondary" disabled={suggestedCount === 0} onClick={acceptAllSuggested}>
          ✓ Accept all {suggestedCount} suggestions
        </button>
        <span className="text-sm text-slate-500">
          Entries are grouped by suggested ledger — fix a whole group at once.
        </span>
      </div>

      <div className="space-y-4">
        {groups.map(([key, txns]) => {
          const isUnmatched = key.startsWith("unmatched:");
          const allSelected = txns.every((t) => selected.has(t.id));
          const total = txns.reduce((s, t) => s + (t.direction === "credit" ? t.amount : -t.amount), 0);
          return (
            <div key={key} className="card overflow-hidden">
              <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-600"
                  checked={allSelected}
                  onChange={(e) => toggleGroup(txns, e.target.checked)}
                />
                <div className="min-w-[14rem] flex-1">
                  <LedgerPicker
                    value={groupOverrides[key] ?? (isUnmatched ? undefined : key)}
                    placeholder={
                      isUnmatched
                        ? `Pick ledger for “${key.slice("unmatched:".length)}”…`
                        : "Choose ledger…"
                    }
                    onChange={(id) => setGroupOverrides((o) => ({ ...o, [key]: id }))}
                  />
                </div>
                <span className="text-sm text-slate-500">
                  {txns.length} {txns.length === 1 ? "entry" : "entries"} · net{" "}
                  <b className={total >= 0 ? "text-emerald-600" : "text-rose-500"}>
                    {fmtINR(Math.abs(total))} {total >= 0 ? "in" : "out"}
                  </b>
                </span>
                {!isUnmatched && !groupOverrides[key] && (
                  <span className="chip bg-emerald-100 text-emerald-700">
                    suggested: {ledgerName(key)}
                  </span>
                )}
              </div>
              <ul className="divide-y divide-slate-50">
                {txns.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand-600"
                      checked={selected.has(p.id)}
                      onChange={() => toggle(p.id)}
                    />
                    <span className="w-24 shrink-0 whitespace-nowrap text-slate-500">
                      {fmtDate(p.date)}
                    </span>
                    <span className="flex-1 truncate text-slate-700" title={p.narration}>
                      {p.narration}
                    </span>
                    <span
                      className={`shrink-0 font-medium ${
                        p.direction === "credit" ? "text-emerald-600" : "text-rose-500"
                      }`}
                    >
                      {p.direction === "credit" ? "+" : "−"}
                      {fmtINR(p.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LEDGER_GROUPS, groupById } from "@/lib/chartOfAccounts";
import { useMunim } from "@/lib/store";
import type { Ledger } from "@/lib/types";

/**
 * Searchable ledger dropdown with inline "create new ledger" — the heart of
 * the fast review flow: if a suggestion is wrong, type a name, pick a group,
 * and the entry goes to the new ledger (and is remembered next time).
 */
export function LedgerPicker({
  value,
  onChange,
  exclude,
  autoFocus,
  placeholder = "Choose ledger…",
}: {
  value?: string;
  onChange: (ledgerId: string) => void;
  exclude?: string[];
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const ledgers = useMunim((s) => s.ledgers);
  const addLedger = useMunim((s) => s.addLedger);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [newGroup, setNewGroup] = useState("grp-indirect-expense");
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = ledgers.find((l) => l.id === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = ledgers.filter((l) => !exclude?.includes(l.id));
    const scored = q
      ? pool.filter((l) => l.name.toLowerCase().includes(q))
      : pool;
    return [...scored].sort((a, b) => {
      const ga = groupById(a.groupId)?.name ?? "";
      const gb = groupById(b.groupId)?.name ?? "";
      return ga === gb ? a.name.localeCompare(b.name) : ga.localeCompare(gb);
    });
  }, [ledgers, query, exclude]);

  useEffect(() => setHighlight(0), [query, open]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setCreating(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  useEffect(() => {
    if (autoFocus) {
      setOpen(true);
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const pick = (l: Ledger) => {
    onChange(l.id);
    setOpen(false);
    setQuery("");
    setCreating(false);
  };

  const createNow = () => {
    const name = query.trim();
    if (!name) return;
    const ledger = addLedger({ name, groupId: newGroup, openingBalance: 0 });
    pick(ledger);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="input flex items-center justify-between text-left"
        onClick={() => {
          setOpen((v) => !v);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
      >
        <span className={selected ? "" : "text-slate-400"}>
          {selected ? selected.name : placeholder}
        </span>
        <span className="text-slate-400">▾</span>
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[16rem] rounded-lg border border-slate-200 bg-white shadow-lg">
          <div className="border-b border-slate-100 p-2">
            <input
              ref={inputRef}
              className="input"
              placeholder="Search or type a new ledger name…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHighlight((h) => Math.min(h + 1, filtered.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlight((h) => Math.max(h - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (filtered[highlight]) pick(filtered[highlight]);
                  else if (query.trim()) setCreating(true);
                } else if (e.key === "Escape") {
                  setOpen(false);
                }
                e.stopPropagation();
              }}
            />
          </div>
          <div className="max-h-64 overflow-y-auto py-1">
            {filtered.map((l, i) => (
              <button
                key={l.id}
                type="button"
                onClick={() => pick(l)}
                onMouseEnter={() => setHighlight(i)}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm ${
                  i === highlight ? "bg-brand-50" : ""
                }`}
              >
                <span>{l.name}</span>
                <span className="ml-3 shrink-0 text-xs text-slate-400">
                  {groupById(l.groupId)?.name}
                </span>
              </button>
            ))}
            {filtered.length === 0 && !creating && (
              <div className="px-3 py-2 text-sm text-slate-500">No matching ledger.</div>
            )}
          </div>
          {query.trim() && (
            <div className="border-t border-slate-100 p-2">
              {creating ? (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-600">
                    Create “{query.trim()}” under:
                  </div>
                  <select
                    className="input"
                    value={newGroup}
                    onChange={(e) => setNewGroup(e.target.value)}
                  >
                    {LEDGER_GROUPS.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <button type="button" className="btn-primary flex-1" onClick={createNow}>
                      Create ledger
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setCreating(false)}
                    >
                      Back
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn-secondary w-full"
                  onClick={() => setCreating(true)}
                >
                  + Create ledger “{query.trim()}”
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

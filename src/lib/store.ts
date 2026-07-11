"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_LEDGERS, groupById } from "./chartOfAccounts";
import { extractPayee, memoryKey, suggestLedger } from "./categorizer";
import { todayISO, uid } from "./format";
import { txnKey } from "./parser";
import type {
  ImportBatch,
  Ledger,
  MemoryRule,
  ParsedRow,
  PendingTxn,
  Settings,
  SuggestSource,
  Voucher,
  VoucherType,
} from "./types";

interface MunimState {
  settings: Settings;
  ledgers: Ledger[];
  vouchers: Voucher[];
  pending: PendingTxn[];
  imports: ImportBatch[];
  memoryRules: MemoryRule[];

  updateSettings: (patch: Partial<Settings>) => void;

  addLedger: (l: Omit<Ledger, "id" | "createdAt">) => Ledger;
  updateLedger: (id: string, patch: Partial<Ledger>) => void;
  deleteLedger: (id: string) => { ok: boolean; reason?: string };

  importStatement: (
    fileName: string,
    bankLedgerId: string,
    rows: ParsedRow[]
  ) => { batch: ImportBatch; added: number; duplicates: number };

  setSuggestion: (pendingId: string, ledgerId: string, source: SuggestSource, confidence: number) => void;
  postPending: (pendingId: string, ledgerId: string) => void;
  postMany: (items: { pendingId: string; ledgerId: string }[]) => number;
  skipPending: (pendingId: string) => void;
  restorePending: (pendingId: string) => void;

  addVoucher: (v: {
    date: string;
    type: VoucherType;
    amount: number;
    drLedgerId: string;
    crLedgerId: string;
    narration: string;
    refNo?: string;
  }) => void;
  deleteVoucher: (id: string) => void;

  resetAll: () => void;
}

const initialSettings: Settings = {
  businessName: "My Books",
  ownerType: "freelancer",
};

/** Build the voucher for a confirmed bank transaction. */
function voucherFromPending(p: PendingTxn, counterLedger: Ledger): Voucher {
  const counterNature = groupById(counterLedger.groupId)?.nature;
  const counterIsMoney =
    counterLedger.groupId === "grp-bank" || counterLedger.groupId === "grp-cash";
  let type: VoucherType;
  if (counterIsMoney) type = "contra";
  else if (p.direction === "credit") type = "receipt";
  else type = "payment";
  // Money in  -> Dr bank,   Cr counter ledger
  // Money out -> Dr counter, Cr bank
  const drLedgerId = p.direction === "credit" ? p.bankLedgerId : counterLedger.id;
  const crLedgerId = p.direction === "credit" ? counterLedger.id : p.bankLedgerId;
  void counterNature;
  return {
    id: uid("vch"),
    date: p.date,
    type,
    amount: p.amount,
    drLedgerId,
    crLedgerId,
    narration: p.narration,
    refNo: p.refNo,
    source: "import",
    importId: p.importId,
    pendingId: p.id,
    createdAt: new Date().toISOString(),
  };
}

/** Upsert a learned payee→ledger rule after the user confirms an entry. */
function learn(rules: MemoryRule[], p: PendingTxn, ledgerId: string): MemoryRule[] {
  const key = memoryKey(p.narration, p.payee);
  if (!key || key.length < 3) return rules;
  const existing = rules.find((r) => r.key === key && r.direction === p.direction);
  if (existing) {
    return rules.map((r) =>
      r === existing
        ? { ...r, ledgerId, hits: r.hits + 1, updatedAt: new Date().toISOString() }
        : r
    );
  }
  const rule: MemoryRule = {
    id: uid("rule"),
    key,
    ledgerId,
    direction: p.direction,
    hits: 1,
    updatedAt: new Date().toISOString(),
  };
  // Keep the rule list bounded.
  const next = [...rules, rule];
  return next.length > 2000 ? next.slice(next.length - 2000) : next;
}

export const useMunim = create<MunimState>()(
  persist(
    (set, get) => ({
      settings: initialSettings,
      ledgers: DEFAULT_LEDGERS,
      vouchers: [],
      pending: [],
      imports: [],
      memoryRules: [],

      updateSettings: (patch) =>
        set((s) => ({ settings: { ...s.settings, ...patch } })),

      addLedger: (l) => {
        const ledger: Ledger = { ...l, id: uid("led"), createdAt: new Date().toISOString() };
        set((s) => ({ ledgers: [...s.ledgers, ledger] }));
        return ledger;
      },

      updateLedger: (id, patch) =>
        set((s) => ({
          ledgers: s.ledgers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
        })),

      deleteLedger: (id) => {
        const s = get();
        const ledger = s.ledgers.find((l) => l.id === id);
        if (!ledger) return { ok: false, reason: "Ledger not found." };
        if (ledger.isSystem) return { ok: false, reason: "Built-in ledgers cannot be deleted." };
        const used =
          s.vouchers.some((v) => v.drLedgerId === id || v.crLedgerId === id) ||
          s.pending.some((p) => p.bankLedgerId === id && p.status !== "posted");
        if (used) return { ok: false, reason: "Ledger has entries. Delete its vouchers first." };
        set((st) => ({
          ledgers: st.ledgers.filter((l) => l.id !== id),
          memoryRules: st.memoryRules.filter((r) => r.ledgerId !== id),
        }));
        return { ok: true };
      },

      importStatement: (fileName, bankLedgerId, rows) => {
        const s = get();
        const existingKeys = new Set(s.pending.map((p) => p.txnKey));
        const batchId = uid("imp");
        const fresh: PendingTxn[] = [];
        let duplicates = 0;

        for (const r of rows) {
          const key = txnKey(bankLedgerId, r.date, r.amount, r.direction, r.narration);
          if (existingKeys.has(key)) {
            duplicates++;
            continue;
          }
          existingKeys.add(key);
          const payee = extractPayee(r.narration);
          const suggestion = suggestLedger(r.narration, r.direction, s.memoryRules, payee);
          fresh.push({
            id: uid("txn"),
            importId: batchId,
            bankLedgerId,
            date: r.date,
            narration: r.narration,
            refNo: r.refNo,
            amount: r.amount,
            direction: r.direction,
            balance: r.balance,
            payee,
            suggestedLedgerId: suggestion?.ledgerId,
            suggestSource: suggestion?.source,
            confidence: suggestion?.confidence,
            status: "pending",
            txnKey: key,
          });
        }

        const dates = fresh.map((p) => p.date).sort();
        const batch: ImportBatch = {
          id: batchId,
          fileName,
          bankLedgerId,
          importedAt: new Date().toISOString(),
          rowCount: fresh.length,
          duplicateCount: duplicates,
          fromDate: dates[0],
          toDate: dates[dates.length - 1],
        };
        set((st) => ({
          pending: [...st.pending, ...fresh],
          imports: [batch, ...st.imports],
        }));
        return { batch, added: fresh.length, duplicates };
      },

      setSuggestion: (pendingId, ledgerId, source, confidence) =>
        set((s) => ({
          pending: s.pending.map((p) =>
            p.id === pendingId
              ? { ...p, suggestedLedgerId: ledgerId, suggestSource: source, confidence }
              : p
          ),
        })),

      postPending: (pendingId, ledgerId) => {
        const s = get();
        const p = s.pending.find((x) => x.id === pendingId);
        const counter = s.ledgers.find((l) => l.id === ledgerId);
        if (!p || !counter || p.status === "posted") return;
        const voucher = voucherFromPending(p, counter);
        set((st) => ({
          vouchers: [...st.vouchers, voucher],
          pending: st.pending.map((x) =>
            x.id === pendingId
              ? { ...x, status: "posted", voucherId: voucher.id, suggestedLedgerId: ledgerId }
              : x
          ),
          memoryRules: learn(st.memoryRules, p, ledgerId),
        }));
      },

      postMany: (items) => {
        const s = get();
        const ledgerMap = new Map(s.ledgers.map((l) => [l.id, l]));
        const newVouchers: Voucher[] = [];
        const postedIds = new Map<string, string>(); // pendingId -> voucherId
        let rules = s.memoryRules;
        for (const { pendingId, ledgerId } of items) {
          const p = s.pending.find((x) => x.id === pendingId);
          const counter = ledgerMap.get(ledgerId);
          if (!p || !counter || p.status === "posted") continue;
          const v = voucherFromPending(p, counter);
          newVouchers.push(v);
          postedIds.set(pendingId, v.id);
          rules = learn(rules, p, ledgerId);
        }
        if (newVouchers.length === 0) return 0;
        const chosen = new Map(items.map((i) => [i.pendingId, i.ledgerId]));
        set((st) => ({
          vouchers: [...st.vouchers, ...newVouchers],
          pending: st.pending.map((x) =>
            postedIds.has(x.id)
              ? {
                  ...x,
                  status: "posted",
                  voucherId: postedIds.get(x.id),
                  suggestedLedgerId: chosen.get(x.id) ?? x.suggestedLedgerId,
                }
              : x
          ),
          memoryRules: rules,
        }));
        return newVouchers.length;
      },

      skipPending: (pendingId) =>
        set((s) => ({
          pending: s.pending.map((p) =>
            p.id === pendingId && p.status === "pending" ? { ...p, status: "skipped" } : p
          ),
        })),

      restorePending: (pendingId) =>
        set((s) => ({
          pending: s.pending.map((p) =>
            p.id === pendingId && p.status === "skipped" ? { ...p, status: "pending" } : p
          ),
        })),

      addVoucher: (v) =>
        set((s) => ({
          vouchers: [
            ...s.vouchers,
            { ...v, id: uid("vch"), source: "manual", createdAt: new Date().toISOString() },
          ],
        })),

      deleteVoucher: (id) => {
        const s = get();
        const v = s.vouchers.find((x) => x.id === id);
        if (!v) return;
        set((st) => ({
          vouchers: st.vouchers.filter((x) => x.id !== id),
          // If it came from an import, put the bank line back in the review queue.
          pending: v.pendingId
            ? st.pending.map((p) =>
                p.id === v.pendingId ? { ...p, status: "pending", voucherId: undefined } : p
              )
            : st.pending,
        }));
      },

      resetAll: () =>
        set({
          settings: initialSettings,
          ledgers: DEFAULT_LEDGERS,
          vouchers: [],
          pending: [],
          imports: [],
          memoryRules: [],
        }),
    }),
    { name: "munim-books", version: 1 }
  )
);

/** Render-safe hydration guard for localStorage-persisted state. */
export function useHydrated(): boolean {
  // zustand/persist rehydrates synchronously from localStorage on the client,
  // but the server render must match the first client render — so gate on mount.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}

export const today = todayISO;

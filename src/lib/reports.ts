import { LEDGER_GROUPS, groupById } from "./chartOfAccounts";
import type { Ledger, LedgerGroup, Voucher } from "./types";

/**
 * Report computations. Everything is derived from vouchers + opening
 * balances; signed balances are positive-for-debit, negative-for-credit.
 */

export interface LedgerBalance {
  ledger: Ledger;
  group: LedgerGroup;
  /** Signed: > 0 means debit balance, < 0 means credit balance. */
  balance: number;
  debitTotal: number;
  creditTotal: number;
}

export function computeBalances(
  ledgers: Ledger[],
  vouchers: Voucher[],
  opts?: { from?: string; to?: string; includeOpening?: boolean }
): Map<string, LedgerBalance> {
  const from = opts?.from;
  const to = opts?.to;
  const includeOpening = opts?.includeOpening ?? true;

  const map = new Map<string, LedgerBalance>();
  for (const l of ledgers) {
    const group = groupById(l.groupId) ?? LEDGER_GROUPS[0];
    map.set(l.id, {
      ledger: l,
      group,
      balance: includeOpening ? l.openingBalance : 0,
      debitTotal: 0,
      creditTotal: 0,
    });
  }
  for (const v of vouchers) {
    if (from && v.date < from) continue;
    if (to && v.date > to) continue;
    const dr = map.get(v.drLedgerId);
    const cr = map.get(v.crLedgerId);
    if (dr) {
      dr.balance += v.amount;
      dr.debitTotal += v.amount;
    }
    if (cr) {
      cr.balance -= v.amount;
      cr.creditTotal += v.amount;
    }
  }
  return map;
}

export interface PnL {
  incomeRows: { ledger: Ledger; amount: number }[];
  expenseRows: { ledger: Ledger; amount: number }[];
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
}

/** P&L over a period — income/expense ledgers only, no opening balances. */
export function computePnL(ledgers: Ledger[], vouchers: Voucher[], from: string, to: string): PnL {
  const balances = computeBalances(ledgers, vouchers, { from, to, includeOpening: false });
  const incomeRows: { ledger: Ledger; amount: number }[] = [];
  const expenseRows: { ledger: Ledger; amount: number }[] = [];
  let totalIncome = 0;
  let totalExpense = 0;

  Array.from(balances.values()).forEach((b) => {
    if (b.group.nature === "income") {
      const amount = -b.balance; // income is credit-nature
      if (Math.abs(amount) > 0.004) {
        incomeRows.push({ ledger: b.ledger, amount });
        totalIncome += amount;
      }
    } else if (b.group.nature === "expense") {
      const amount = b.balance;
      if (Math.abs(amount) > 0.004) {
        expenseRows.push({ ledger: b.ledger, amount });
        totalExpense += amount;
      }
    }
  });

  incomeRows.sort((a, b) => b.amount - a.amount);
  expenseRows.sort((a, b) => b.amount - a.amount);
  return { incomeRows, expenseRows, totalIncome, totalExpense, netProfit: totalIncome - totalExpense };
}

export interface BalanceSheet {
  assetRows: { ledger: Ledger; amount: number }[];
  liabilityRows: { ledger: Ledger; amount: number }[];
  totalAssets: number;
  totalLiabilities: number;
  /** P&L for all time up to `to`, folded into the liabilities side. */
  accumulatedProfit: number;
}

export function computeBalanceSheet(ledgers: Ledger[], vouchers: Voucher[], to: string): BalanceSheet {
  const balances = computeBalances(ledgers, vouchers, { to, includeOpening: true });
  const assetRows: { ledger: Ledger; amount: number }[] = [];
  const liabilityRows: { ledger: Ledger; amount: number }[] = [];
  let totalAssets = 0;
  let totalLiabilities = 0;
  let accumulatedProfit = 0;

  Array.from(balances.values()).forEach((b) => {
    if (b.group.nature === "asset") {
      if (Math.abs(b.balance) > 0.004) {
        assetRows.push({ ledger: b.ledger, amount: b.balance });
        totalAssets += b.balance;
      }
    } else if (b.group.nature === "liability") {
      const amount = -b.balance;
      if (Math.abs(amount) > 0.004) {
        liabilityRows.push({ ledger: b.ledger, amount });
        totalLiabilities += amount;
      }
    } else if (b.group.nature === "income") {
      accumulatedProfit += -b.balance;
    } else if (b.group.nature === "expense") {
      accumulatedProfit -= b.balance;
    }
  });

  assetRows.sort((a, b) => b.amount - a.amount);
  liabilityRows.sort((a, b) => b.amount - a.amount);
  return { assetRows, liabilityRows, totalAssets, totalLiabilities, accumulatedProfit };
}

export interface MonthlyPoint {
  month: string; // yyyy-MM
  label: string; // "Apr", "May", …
  income: number;
  expense: number;
}

/** Month-by-month income vs expense for a financial year (Apr → Mar). */
export function monthlySeries(
  ledgers: Ledger[],
  vouchers: Voucher[],
  fyStartYear: number
): MonthlyPoint[] {
  const natureOf = new Map(ledgers.map((l) => [l.id, groupById(l.groupId)?.nature]));
  const points: MonthlyPoint[] = [];
  const labels = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
  for (let i = 0; i < 12; i++) {
    const m = ((i + 3) % 12) + 1;
    const y = m >= 4 ? fyStartYear : fyStartYear + 1;
    points.push({ month: `${y}-${String(m).padStart(2, "0")}`, label: labels[i], income: 0, expense: 0 });
  }
  const idx = new Map(points.map((p, i) => [p.month, i]));
  for (const v of vouchers) {
    const key = v.date.slice(0, 7);
    const i = idx.get(key);
    if (i == null) continue;
    if (natureOf.get(v.crLedgerId) === "income") points[i].income += v.amount;
    if (natureOf.get(v.drLedgerId) === "expense") points[i].expense += v.amount;
  }
  return points;
}

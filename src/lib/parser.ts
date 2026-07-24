import * as XLSX from "xlsx";
import { PdfNoTextError, PdfPasswordRequiredError, extractPdfGrid } from "./pdfStatement";
import type { ParsedRow, ParseResult, TxnDirection } from "./types";

/**
 * Bank statement parser for CSV / XLS / XLSX exports from Indian banks
 * (HDFC, ICICI, SBI, Axis, Kotak and most others).
 *
 * Strategy: read the file into a grid of cells, locate the header row by
 * matching column-name synonyms, then parse each following row with
 * tolerant date/amount handling. Rows that don't parse (totals, blank
 * separators, "opening balance" lines) are skipped and counted.
 */

// ---------------------------------------------------------------- headers

const DATE_HEADERS = [
  "txn date", "transaction date", "tran date", "value date", "value dt",
  "post date", "posting date", "date",
];
const NARRATION_HEADERS = [
  "narration", "description", "particulars", "transaction remarks",
  "transaction details", "remarks", "details", "transaction description",
];
const REF_HEADERS = [
  "chq / ref no", "chq/ref no", "cheque no", "chq no", "ref no", "ref.no",
  "reference no", "reference number", "utr", "instrument id", "ref no./cheque no",
];
const DEBIT_HEADERS = [
  "withdrawal amt", "withdrawal amount", "withdrawal (dr)", "withdrawals",
  "debit amount", "debit amt", "withdrawal", "debit", "dr amount", "dr",
];
const CREDIT_HEADERS = [
  "deposit amt", "deposit amount", "deposit (cr)", "deposits",
  "credit amount", "credit amt", "deposit", "credit", "cr amount", "cr",
];
const AMOUNT_HEADERS = ["transaction amount", "amount (inr)", "amount", "amt"];
const DRCR_HEADERS = ["dr / cr", "dr/cr", "cr/dr", "type", "transaction type", "dr|cr"];
const BALANCE_HEADERS = [
  "closing balance", "available balance", "running balance", "balance amt", "balance",
];

const norm = (s: unknown) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

function matchHeader(cell: string, candidates: string[]): boolean {
  if (!cell) return false;
  // Short candidates ("dr", "cr", "amt") must match exactly, otherwise
  // "dr" would claim a "Dr / Cr" type column or "cr" would claim
  // "Description". Longer candidates match as substrings.
  return candidates.some((c) =>
    c.length <= 3 ? cell === c : cell === c || cell.startsWith(c) || cell.includes(c)
  );
}

interface ColumnMap {
  date: number;
  narration: number;
  ref?: number;
  debit?: number;
  credit?: number;
  amount?: number;
  drcr?: number;
  balance?: number;
}

function detectColumns(grid: unknown[][]): { map: ColumnMap; headerRow: number } | null {
  const limit = Math.min(grid.length, 40);
  for (let r = 0; r < limit; r++) {
    const row = grid[r] ?? [];
    const cells = row.map(norm);
    const find = (cands: string[], exclude: number[] = []) => {
      for (let i = 0; i < cells.length; i++) {
        if (exclude.includes(i)) continue;
        if (matchHeader(cells[i], cands)) return i;
      }
      return -1;
    };

    const date = find(DATE_HEADERS);
    if (date < 0) continue;
    const narration = find(NARRATION_HEADERS, [date]);
    if (narration < 0) continue;

    // Detect a combined "Dr / Cr" type column before the amount columns so
    // it can't be mistaken for a debit or credit amount column.
    const drcr = find(DRCR_HEADERS, [date, narration]);
    const debit = find(DEBIT_HEADERS, [date, narration, drcr]);
    const credit = find(CREDIT_HEADERS, [date, narration, drcr, debit]);
    const amount = find(AMOUNT_HEADERS, [date, narration, drcr, debit, credit]);

    // Need either separate debit/credit columns, or a single amount column.
    if (!((debit >= 0 && credit >= 0) || amount >= 0)) continue;

    const map: ColumnMap = { date, narration };
    const ref = find(REF_HEADERS, [date, narration, debit, credit, amount, drcr]);
    const balance = find(BALANCE_HEADERS, [date, narration, debit, credit, amount, drcr, ref]);
    if (ref >= 0) map.ref = ref;
    if (debit >= 0) map.debit = debit;
    if (credit >= 0) map.credit = credit;
    if (amount >= 0) map.amount = amount;
    if (drcr >= 0) map.drcr = drcr;
    if (balance >= 0) map.balance = balance;
    return { map, headerRow: r };
  }
  return null;
}

// ------------------------------------------------------------------ dates

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

function toISO(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  if (y < 1990 || y > 2100) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Excel serial date -> ISO. */
function excelSerialToISO(serial: number): string | null {
  if (serial < 20000 || serial > 60000) return null; // ~1954..2064
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const dt = new Date(ms);
  return toISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function parseDateCell(cell: unknown): string | null {
  if (cell == null || cell === "") return null;
  if (cell instanceof Date && !isNaN(cell.getTime())) {
    return toISO(cell.getFullYear(), cell.getMonth() + 1, cell.getDate());
  }
  if (typeof cell === "number") return excelSerialToISO(cell);

  const s = String(cell).trim().replace(/['.]/g, (ch) => (ch === "." ? "-" : ""));
  if (!s) return null;

  // yyyy-mm-dd / yyyy/mm/dd
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return toISO(+m[1], +m[2], +m[3]);

  // dd-mm-yyyy / dd/mm/yyyy / dd-mm-yy  (Indian banks are always day-first)
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    return toISO(y, +m[2], +m[1]);
  }

  // dd MMM yyyy / dd-MMM-yy / MMM dd, yyyy
  m = s.match(/^(\d{1,2})[\s-]([a-zA-Z]{3,9})[\s-,]+(\d{2,4})/);
  if (m) {
    const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
    let y = +m[3];
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    return mon ? toISO(y, mon, +m[1]) : null;
  }
  m = s.match(/^([a-zA-Z]{3,9})[\s-](\d{1,2})[\s,-]+(\d{2,4})/);
  if (m) {
    const mon = MONTHS[m[1].slice(0, 3).toLowerCase()];
    let y = +m[3];
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    return mon ? toISO(y, mon, +m[2]) : null;
  }
  return null;
}

// ---------------------------------------------------------------- amounts

/** Parse "1,23,456.78", "₹ 500", "(200)", "1200 Cr", "-350". */
export function parseAmountCell(cell: unknown): number | null {
  if (cell == null || cell === "") return null;
  if (typeof cell === "number") return isFinite(cell) ? cell : null;
  let s = String(cell).trim();
  if (!s || s === "-" || s === "--") return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/\bdr\.?$/i.test(s)) negative = true;
  s = s.replace(/\b(cr|dr)\.?$/i, "");
  s = s.replace(/[₹$,\s]/g, "").replace(/inr/gi, "");
  if (!s || !/^[-+]?\d*\.?\d+$/.test(s)) return null;
  const n = parseFloat(s);
  if (!isFinite(n)) return null;
  return negative ? -Math.abs(n) : n;
}

// ---------------------------------------------------------------- rows

/** Fingerprint for de-duplication across re-uploads. */
export function txnKey(
  bankLedgerId: string,
  date: string,
  amount: number,
  direction: TxnDirection,
  narration: string
): string {
  const n = norm(narration).replace(/[^a-z0-9]/g, "").slice(0, 48);
  return `${bankLedgerId}|${date}|${amount.toFixed(2)}|${direction}|${n}`;
}

const SUMMARY_ROW = /(opening|closing)\s+balance|^total\b|grand total|statement summary|carried forward|brought forward/i;

export function parseGrid(grid: unknown[][]): ParseResult {
  const detected = detectColumns(grid);
  if (!detected) {
    return {
      rows: [],
      skipped: 0,
      warnings: [
        "Could not find the statement's header row (Date / Narration / Withdrawal / Deposit columns). Try downloading the statement again as XLS or CSV from net-banking.",
      ],
    };
  }
  const { map, headerRow } = detected;
  const rows: ParsedRow[] = [];
  let skipped = 0;
  const warnings: string[] = [];

  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const rawNarration = String(row[map.narration] ?? "").replace(/\s+/g, " ").trim();
    const date = parseDateCell(row[map.date]);

    if (!date) {
      // Not a transaction row (blank line, footer, totals…)
      const hasContent = row.some((c) => String(c ?? "").trim() !== "");
      if (hasContent) skipped++;
      continue;
    }
    if (SUMMARY_ROW.test(rawNarration)) {
      skipped++;
      continue;
    }

    let amount: number | null = null;
    let direction: TxnDirection | null = null;

    if (map.debit != null || map.credit != null) {
      const dr = map.debit != null ? parseAmountCell(row[map.debit]) : null;
      const cr = map.credit != null ? parseAmountCell(row[map.credit]) : null;
      if (dr != null && Math.abs(dr) > 0.004) {
        amount = Math.abs(dr);
        direction = "debit";
      } else if (cr != null && Math.abs(cr) > 0.004) {
        amount = Math.abs(cr);
        direction = "credit";
      }
    }
    if (amount == null && map.amount != null) {
      const a = parseAmountCell(row[map.amount]);
      if (a != null && Math.abs(a) > 0.004) {
        amount = Math.abs(a);
        if (map.drcr != null) {
          const t = norm(row[map.drcr]);
          direction = t.startsWith("c") ? "credit" : t.startsWith("d") ? "debit" : null;
        }
        if (!direction) direction = a < 0 ? "debit" : "credit";
      }
    }

    if (amount == null || !direction) {
      skipped++;
      continue;
    }

    const balance =
      map.balance != null ? parseAmountCell(row[map.balance]) ?? undefined : undefined;
    const refNo =
      map.ref != null ? String(row[map.ref] ?? "").trim() || undefined : undefined;

    rows.push({
      date,
      narration: rawNarration || "(no narration)",
      refNo,
      amount: Math.round(amount * 100) / 100,
      direction,
      balance,
    });
  }

  if (rows.length === 0) {
    warnings.push("Header row found, but no transaction rows could be parsed.");
  }
  return { rows, skipped, warnings };
}

// ------------------------------------------------------------- CSV reader

/** Minimal RFC-4180-ish CSV parser (handles quoted fields with commas/newlines). */
export function parseCSV(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      out.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  out.push(row);
  return out;
}

// -------------------------------------------------------- reconciliation

/**
 * Cross-check parsed rows against their own Closing Balance column, where
 * present: balance[i] should equal balance[i-1] +/- amount[i]. This is a
 * strong, self-contained signal that column alignment and Dr/Cr direction
 * were extracted correctly — most valuable for PDF imports, where there is
 * no real table structure to rely on.
 */
export function runningBalanceCheck(
  rows: ParsedRow[]
): { checked: number; matched: number } | null {
  const withBalance = rows.filter((r) => typeof r.balance === "number");
  if (withBalance.length < 2) return null;
  let checked = 0;
  let matched = 0;
  for (let i = 1; i < withBalance.length; i++) {
    const prev = withBalance[i - 1];
    const cur = withBalance[i];
    if (prev.balance == null || cur.balance == null) continue;
    checked++;
    const expected = prev.balance + (cur.direction === "credit" ? cur.amount : -cur.amount);
    if (Math.abs(expected - cur.balance) < 0.02) matched++;
  }
  return checked > 0 ? { checked, matched } : null;
}

// ------------------------------------------------------------ entry point

const PDF_BEST_EFFORT_WARNING =
  "PDF import reconstructs the table from text positions on the page (a PDF has no real spreadsheet structure) — please double-check dates, amounts and whether each entry landed as money in or money out before importing. CSV/XLS from net-banking is more reliable if you have the option.";

export async function parseStatementFile(file: File, password?: string): Promise<ParseResult> {
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith(".csv") || name.endsWith(".txt")) {
      const text = await file.text();
      return parseGrid(parseCSV(text));
    }
    if (name.endsWith(".xls") || name.endsWith(".xlsx") || name.endsWith(".xlsb")) {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array", cellDates: false });
      // Pick the sheet with the most rows — statements sometimes ship with
      // an info/disclaimer sheet first.
      let best: unknown[][] = [];
      for (const sheetName of wb.SheetNames) {
        const sheet = wb.Sheets[sheetName];
        const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          raw: true,
          defval: "",
        });
        if (grid.length > best.length) best = grid;
      }
      return parseGrid(best);
    }
    if (name.endsWith(".pdf")) {
      try {
        const grid = await extractPdfGrid(file, password);
        const result = parseGrid(grid);
        const warnings = [PDF_BEST_EFFORT_WARNING, ...result.warnings];
        const recon = runningBalanceCheck(result.rows);
        if (recon) {
          const pct = Math.round((recon.matched / recon.checked) * 100);
          warnings.push(
            pct === 100
              ? `Running-balance check passed on all ${recon.checked} entries with a closing balance — strong sign the extraction is correct.`
              : `Running-balance check: only ${recon.matched} of ${recon.checked} entries reconcile against the statement's closing balance (${pct}%) — review the preview carefully, some rows may be misaligned.`
          );
        }
        return { ...result, warnings, fromPdf: true };
      } catch (err) {
        if (err instanceof PdfPasswordRequiredError) {
          return { rows: [], skipped: 0, warnings: [], needsPassword: true, passwordIncorrect: err.wasIncorrect };
        }
        if (err instanceof PdfNoTextError) {
          return {
            rows: [],
            skipped: 0,
            warnings: [
              "This PDF has no selectable text — it looks like a scanned image rather than a bank-generated statement, so nothing can be extracted from it. Please download the statement as CSV or XLS/XLSX from net-banking instead.",
            ],
          };
        }
        throw err;
      }
    }
    return {
      rows: [],
      skipped: 0,
      warnings: ["Unsupported file type. Upload a CSV, XLS, XLSX or PDF bank statement."],
    };
  } catch (err) {
    return {
      rows: [],
      skipped: 0,
      warnings: [`Failed to read file: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
}

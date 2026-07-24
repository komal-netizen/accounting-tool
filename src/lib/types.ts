/** Core domain types for Munim's double-entry books. */

export type GroupNature = "asset" | "liability" | "income" | "expense";

export interface LedgerGroup {
  id: string;
  name: string;
  nature: GroupNature;
}

export interface Ledger {
  id: string;
  name: string;
  groupId: string;
  /** Signed opening balance: positive = debit, negative = credit. */
  openingBalance: number;
  isBank?: boolean;
  bankName?: string;
  accountNumber?: string;
  /** Optional GST rate (%) for income ledgers — used by the GST summary report. */
  gstRate?: number;
  /** Built-in ledgers that rules point at; cannot be deleted. */
  isSystem?: boolean;
  createdAt: string;
}

export type VoucherType = "receipt" | "payment" | "contra" | "journal";

export interface Voucher {
  id: string;
  date: string; // yyyy-MM-dd
  type: VoucherType;
  amount: number; // always positive
  drLedgerId: string;
  crLedgerId: string;
  narration: string;
  refNo?: string;
  source: "import" | "manual";
  importId?: string;
  pendingId?: string;
  createdAt: string;
}

export type TxnDirection = "credit" | "debit"; // credit = money into the bank account

export type SuggestSource = "memory" | "rule" | "ai";

export interface PendingTxn {
  id: string;
  importId: string;
  bankLedgerId: string;
  date: string; // yyyy-MM-dd
  narration: string;
  refNo?: string;
  amount: number; // positive
  direction: TxnDirection;
  balance?: number;
  /** Counterparty extracted from the narration (UPI/NEFT/IMPS/POS parsing). */
  payee?: string;
  suggestedLedgerId?: string;
  suggestSource?: SuggestSource;
  confidence?: number;
  status: "pending" | "posted" | "skipped";
  voucherId?: string;
  /** Fingerprint used to de-duplicate re-uploaded statements. */
  txnKey: string;
}

export interface ImportBatch {
  id: string;
  fileName: string;
  bankLedgerId: string;
  importedAt: string;
  rowCount: number;
  duplicateCount: number;
  fromDate?: string;
  toDate?: string;
}

/** Learned mapping: normalized payee/keyword -> ledger the user chose. */
export interface MemoryRule {
  id: string;
  key: string;
  ledgerId: string;
  direction?: TxnDirection;
  hits: number;
  updatedAt: string;
}

export interface Settings {
  businessName: string;
  ownerType: "freelancer" | "salaried" | "business";
  gstin?: string;
  pan?: string;
}

export interface ParsedRow {
  date: string; // yyyy-MM-dd
  narration: string;
  refNo?: string;
  amount: number;
  direction: TxnDirection;
  balance?: number;
}

export interface ParseResult {
  rows: ParsedRow[];
  skipped: number;
  warnings: string[];
  /** True when the file is a password-protected PDF and no (or the wrong) password was supplied. */
  needsPassword?: boolean;
  /** When needsPassword is true, distinguishes "never asked" from "wrong password, ask again". */
  passwordIncorrect?: boolean;
  /** True when rows came from best-effort PDF text-position reconstruction, not a real table. */
  fromPdf?: boolean;
}

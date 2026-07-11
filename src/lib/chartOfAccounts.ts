import type { Ledger, LedgerGroup } from "./types";

/**
 * Tally-style ledger groups, trimmed to what freelancers, salaried people
 * and small businesses in India actually need.
 */
export const LEDGER_GROUPS: LedgerGroup[] = [
  { id: "grp-bank", name: "Bank Accounts", nature: "asset" },
  { id: "grp-cash", name: "Cash-in-Hand", nature: "asset" },
  { id: "grp-debtors", name: "Sundry Debtors", nature: "asset" },
  { id: "grp-investments", name: "Investments", nature: "asset" },
  { id: "grp-fixed-assets", name: "Fixed Assets", nature: "asset" },
  { id: "grp-loans-adv", name: "Loans & Advances (Asset)", nature: "asset" },
  { id: "grp-capital", name: "Capital Account", nature: "liability" },
  { id: "grp-creditors", name: "Sundry Creditors", nature: "liability" },
  { id: "grp-loans", name: "Loans (Liability)", nature: "liability" },
  { id: "grp-duties", name: "Duties & Taxes", nature: "liability" },
  { id: "grp-direct-income", name: "Direct Income", nature: "income" },
  { id: "grp-indirect-income", name: "Indirect Income", nature: "income" },
  { id: "grp-direct-expense", name: "Direct Expenses", nature: "expense" },
  { id: "grp-indirect-expense", name: "Indirect Expenses", nature: "expense" },
];

export const groupById = (id: string): LedgerGroup | undefined =>
  LEDGER_GROUPS.find((g) => g.id === id);

const L = (
  id: string,
  name: string,
  groupId: string,
  extra?: Partial<Ledger>
): Ledger => ({
  id,
  name,
  groupId,
  openingBalance: 0,
  isSystem: true,
  createdAt: "2024-04-01T00:00:00.000Z",
  ...extra,
});

/**
 * Default chart of accounts. IDs are stable ("led-*") so the built-in
 * categorization rules can point at them.
 */
export const DEFAULT_LEDGERS: Ledger[] = [
  L("led-cash", "Cash", "grp-cash"),

  // Income
  L("led-prof-fees", "Professional Fees / Sales", "grp-direct-income"),
  L("led-salary-income", "Salary Income", "grp-direct-income"),
  L("led-interest-income", "Interest Income", "grp-indirect-income"),
  L("led-dividend-income", "Dividend Income", "grp-indirect-income"),
  L("led-rent-received", "Rent Received", "grp-indirect-income"),
  L("led-refunds", "Refunds & Cashback", "grp-indirect-income"),
  L("led-other-income", "Other Income", "grp-indirect-income"),

  // Expenses — business
  L("led-rent-paid", "Rent Paid", "grp-indirect-expense"),
  L("led-salaries-paid", "Salaries & Wages Paid", "grp-indirect-expense"),
  L("led-electricity", "Electricity & Utilities", "grp-indirect-expense"),
  L("led-telecom", "Telephone & Internet", "grp-indirect-expense"),
  L("led-software", "Software & Hosting", "grp-indirect-expense"),
  L("led-advertising", "Advertising & Marketing", "grp-indirect-expense"),
  L("led-office", "Office Expenses", "grp-indirect-expense"),
  L("led-professional", "Legal & Professional Charges", "grp-indirect-expense"),
  L("led-bank-charges", "Bank Charges", "grp-indirect-expense"),
  L("led-interest-paid", "Interest & Loan Charges", "grp-indirect-expense"),

  // Expenses — personal / mixed
  L("led-food", "Food & Dining", "grp-indirect-expense"),
  L("led-groceries", "Groceries", "grp-indirect-expense"),
  L("led-shopping", "Shopping", "grp-indirect-expense"),
  L("led-fuel", "Fuel", "grp-indirect-expense"),
  L("led-travel", "Travel & Conveyance", "grp-indirect-expense"),
  L("led-subscriptions", "Subscriptions & Entertainment", "grp-indirect-expense"),
  L("led-medical", "Medical & Health", "grp-indirect-expense"),
  L("led-education", "Education", "grp-indirect-expense"),
  L("led-insurance", "Insurance Premium", "grp-indirect-expense"),
  L("led-donation", "Donations", "grp-indirect-expense"),
  L("led-misc-expense", "Miscellaneous Expenses", "grp-indirect-expense"),

  // Assets / liabilities
  L("led-mf-investments", "Mutual Funds & Shares", "grp-investments"),
  L("led-fd-investments", "Fixed / Recurring Deposits", "grp-investments"),
  L("led-loan-emi", "Loan Account (EMI)", "grp-loans"),
  L("led-credit-card", "Credit Card", "grp-loans"),
  L("led-gst-payable", "GST Payable", "grp-duties"),
  L("led-tds", "TDS / Income Tax", "grp-duties"),
  L("led-capital", "Owner's Capital", "grp-capital"),
  L("led-drawings", "Drawings (Personal)", "grp-capital"),
  L("led-suspense", "Suspense (Unclassified)", "grp-loans-adv"),
];

import type { Ledger, Voucher } from "./types";
import { groupById } from "./chartOfAccounts";
import { fyRange } from "./format";

/**
 * Indian tax & accounting compliance rules encoded as data, so the app can
 * give personalized applicability checks and a due-date calendar.
 *
 * RULES_AS_OF marks when these figures were last verified against
 * government/major-practitioner sources. Update this file when the GST
 * Council or Finance Act changes the numbers.
 */

export const RULES_AS_OF = "July 2026";

// ------------------------------------------------------------------ GST

/** GST 2.0 slab structure (56th GST Council meeting, effective 22-Sep-2025). */
export const GST_SLABS = [
  { rate: 0, label: "Nil / Exempt", examples: "Essential food (dairy, roti, paneer), 33 lifesaving drugs, education materials, individual health & life insurance" },
  { rate: 5, label: "Merit rate", examples: "Packaged food, household essentials (soap, toothpaste), footwear & apparel (mass), agri inputs, most items earlier at 12%" },
  { rate: 18, label: "Standard rate", examples: "Most goods & services — electronics, small cars, restaurants (non-specified), professional services, items earlier at 28%" },
  { rate: 40, label: "De-merit rate", examples: "Luxury cars, tobacco & pan masala, aerated/sugary drinks, online money gaming (replaces 28% + cess)" },
] as const;

export const GST_RULES = {
  slabNote:
    "GST 2.0 (effective 22 September 2025) abolished the 12% and 28% slabs. Current structure: 0%, 5%, 18% and a 40% de-merit rate.",
  registration: {
    goodsNormal: 40_00_000,
    goodsSpecial: 20_00_000,
    servicesNormal: 20_00_000,
    servicesSpecial: 10_00_000,
    note: "Aggregate annual turnover thresholds for compulsory registration. Special-category states (NE states, Uttarakhand etc.) have the lower limits. Registration is compulsory regardless of turnover for inter-state supply of goods, e-commerce sellers, etc.",
  },
  composition: {
    goods: 1_50_00_000,
    goodsSpecialStates: 75_00_000,
    services: 50_00_000,
    note: "Composition scheme: pay a flat rate (1% traders/manufacturers, 5% restaurants, 6% services) with quarterly CMP-08 payments and annual GSTR-4, but no input tax credit and no inter-state sales.",
  },
  eInvoice: {
    turnoverThreshold: 5_00_00_000,
    reportingWindowTurnover: 10_00_00_000,
    reportingWindowDays: 30,
    note: "e-Invoicing (IRN from the Invoice Registration Portal) is mandatory for B2B invoices once aggregate turnover exceeds ₹5 crore in any FY since 2017-18. Businesses with turnover ≥ ₹10 crore must report invoices to the IRP within 30 days of invoice date (from 1-Apr-2025) or the portal rejects them.",
  },
  eWayBill: {
    interStateThreshold: 50_000,
    note: "E-way bill is mandatory for moving goods worth over ₹50,000 inter-state (many states set higher intra-state limits, up to ₹2 lakh). Not applicable to pure service providers.",
    changes: [
      "E-way bills cannot be generated for documents older than 180 days, and total extensions are capped at 360 days (from 1-Jan-2025).",
      "Multi-factor authentication is mandatory on the e-way bill / e-invoice portals for all taxpayers (phased through 2025).",
      "E-Way Bill 2.0 portal (from July 2025) runs in parallel with the main portal for uninterrupted generation.",
      "From 1-Aug-2026: Ship-to GSTIN becomes mandatory in IRN & e-way bill APIs when ship-to details exist, and a voluntary e-way bill closure facility lets supplier/recipient/transporter mark delivery complete.",
    ],
  },
  returns: {
    threeYearBar:
      "GST returns (GSTR-1, 3B, annual…) cannot be filed more than 3 years after their due date (enforced from the July 2025 tax period) — pending periods get permanently blocked.",
    hardLocking:
      "GSTR-3B tax liability is auto-populated from GSTR-1/IFF and hard-locked (non-editable) from the July 2025 period; corrections must flow through GSTR-1A. Inter-state supply table 3.2 is non-editable from the November 2025 period.",
    annualReturn:
      "GSTR-9 annual return is due 31 December after the FY (mandatory above ₹2 crore turnover); GSTR-9C reconciliation applies above ₹5 crore.",
  },
} as const;

// ----------------------------------------------------------- Income tax

export const INCOME_TAX_RULES = {
  newAct:
    "The Income-tax Act, 2025 replaced the 1961 Act from 1 April 2026. It uses a single 'tax year' (ending 31 March) instead of previous year/assessment year, and renumbers sections (e.g. presumptive taxation for professionals, old 44ADA, is now Section 58) — the substantive rules below are unchanged.",
  presumptive44AD: {
    limit: 3_00_00_000,
    limitCashHeavy: 2_00_00_000,
    digitalShareRequired: 0.95,
    deemedProfitDigital: 0.06,
    deemedProfitCash: 0.08,
    note: "Small businesses: declare 6% of digital receipts (8% of cash receipts) as income, no books/audit needed. ₹3 crore turnover limit applies when ≥95% of receipts are digital, else ₹2 crore.",
  },
  presumptive44ADA: {
    limit: 75_00_000,
    limitCashHeavy: 50_00_000,
    digitalShareRequired: 0.95,
    deemedProfit: 0.5,
    note: "Specified professionals (IT, consultancy, legal, medical, accountancy…): declare 50% of gross receipts as income. ₹75 lakh limit applies when ≥95% of receipts are digital, else ₹50 lakh.",
  },
  taxAudit44AB: {
    businessLimit: 10_00_00_000,
    businessLimitCashHeavy: 1_00_00_000,
    professionLimit: 50_00_000,
    note: "Tax audit is required when business turnover exceeds ₹10 crore (₹1 crore if cash receipts/payments exceed 5%), or professional gross receipts exceed ₹50 lakh (unless fully covered by presumptive 44ADA).",
  },
  advanceTax: {
    installments: [
      { due: "15 June", cumulative: 0.15 },
      { due: "15 September", cumulative: 0.45 },
      { due: "15 December", cumulative: 0.75 },
      { due: "15 March", cumulative: 1.0 },
    ],
    presumptiveNote:
      "Presumptive taxpayers (44AD/44ADA) pay 100% of advance tax in a single installment by 15 March.",
    threshold: 10_000,
  },
  tdsQuickRef: [
    { section: "194J", what: "Professional fees (10%) / technical services (2%)", threshold: "₹50,000 per year" },
    { section: "194C", what: "Contractor payments (1% individual / 2% others)", threshold: "₹30,000 single or ₹1,00,000 per year" },
    { section: "194I", what: "Rent — land/building 10%, plant & machinery 2%", threshold: "₹50,000 per month" },
    { section: "194A", what: "Interest other than securities (10%)", threshold: "₹50,000 per year (₹1,00,000 senior citizens)" },
    { section: "194H", what: "Commission / brokerage (2%)", threshold: "₹20,000 per year" },
  ],
} as const;

// ------------------------------------------------------------ validators

export const isValidGSTIN = (s: string) =>
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s.toUpperCase());

export const isValidPAN = (s: string) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(s.toUpperCase());

// -------------------------------------------------------- due date calendar

export interface Deadline {
  date: string; // yyyy-MM-dd
  title: string;
  detail: string;
  regime: "GST" | "Income Tax";
}

const d = (y: number, m: number, day: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/** Recurring compliance calendar for a financial year (Apr fyStart → Mar fyStart+1). */
export function complianceCalendar(fyStart: number): Deadline[] {
  const out: Deadline[] = [];
  // Monthly GST cycle: GSTR-1 by 11th, GSTR-3B by 20th of the following month.
  for (let i = 0; i < 12; i++) {
    const periodMonth = ((i + 3) % 12) + 1; // Apr..Mar
    const periodYear = periodMonth >= 4 ? fyStart : fyStart + 1;
    const dueMonth = (periodMonth % 12) + 1;
    const dueYear = periodMonth === 12 ? periodYear + 1 : periodYear;
    const label = new Date(Date.UTC(periodYear, periodMonth - 1)).toLocaleString("en-IN", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    });
    out.push({
      date: d(dueYear, dueMonth, 11),
      title: `GSTR-1 (${label})`,
      detail: "Outward supplies return for monthly filers",
      regime: "GST",
    });
    out.push({
      date: d(dueYear, dueMonth, 20),
      title: `GSTR-3B (${label})`,
      detail: "Summary return & tax payment for monthly filers (QRMP: 22nd/24th after quarter)",
      regime: "GST",
    });
  }
  // Advance tax
  out.push(
    { date: d(fyStart, 6, 15), title: "Advance tax — 15%", detail: "1st installment (not for presumptive)", regime: "Income Tax" },
    { date: d(fyStart, 9, 15), title: "Advance tax — 45%", detail: "2nd installment (cumulative)", regime: "Income Tax" },
    { date: d(fyStart, 12, 15), title: "Advance tax — 75%", detail: "3rd installment (cumulative)", regime: "Income Tax" },
    { date: d(fyStart + 1, 3, 15), title: "Advance tax — 100%", detail: "Final installment; presumptive taxpayers pay everything by this date", regime: "Income Tax" }
  );
  // Annual returns for the PREVIOUS financial year fall inside this FY.
  out.push(
    {
      date: d(fyStart, 7, 31),
      title: `ITR — salaried (FY ${fyStart - 1}-${String(fyStart % 100).padStart(2, "0")})`,
      detail: "ITR-1/ITR-2 due date (no audit)",
      regime: "Income Tax",
    },
    {
      date: d(fyStart, 8, 31),
      title: "ITR — business/profession (non-audit)",
      detail: "ITR-3/ITR-4 due date for non-audit cases (per CBDT calendar for AY starting this year)",
      regime: "Income Tax",
    },
    {
      date: d(fyStart, 9, 30),
      title: "Tax audit report (44AB)",
      detail: "Audit report due one month before the audited ITR",
      regime: "Income Tax",
    },
    {
      date: d(fyStart, 10, 31),
      title: "ITR — audited cases",
      detail: "ITR due date where tax audit applies",
      regime: "Income Tax",
    },
    {
      date: d(fyStart, 12, 31),
      title: `GSTR-9 / 9C (FY ${fyStart - 1}-${String(fyStart % 100).padStart(2, "0")})`,
      detail: "Annual GST return (turnover > ₹2 cr) and reconciliation (> ₹5 cr)",
      regime: "GST",
    }
  );
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ------------------------------------------------- personalized checks

export interface ComplianceCheck {
  title: string;
  status: "ok" | "action" | "info";
  detail: string;
}

/**
 * Applicability checks computed from the user's actual books for a FY.
 * Bank receipts are treated as digital receipts (they are, by definition).
 */
export function evaluateCompliance(
  ledgers: Ledger[],
  vouchers: Voucher[],
  fyStart: number,
  ownerType: "freelancer" | "salaried" | "business"
): ComplianceCheck[] {
  const { from, to } = fyRange(fyStart);
  const natureOf = new Map(ledgers.map((l) => [l.id, groupById(l.groupId)?.nature]));
  const isCashLedger = (id: string) => ledgers.find((l) => l.id === id)?.groupId === "grp-cash";

  let grossReceipts = 0;
  let salaryReceipts = 0;
  let cashReceipts = 0;
  for (const v of vouchers) {
    if (v.date < from || v.date > to) continue;
    if (natureOf.get(v.crLedgerId) === "income") {
      grossReceipts += v.amount;
      if (v.crLedgerId === "led-salary-income") salaryReceipts += v.amount;
      if (isCashLedger(v.drLedgerId)) cashReceipts += v.amount;
    }
  }
  const businessReceipts = grossReceipts - salaryReceipts;
  const digitalShare = grossReceipts > 0 ? 1 - cashReceipts / grossReceipts : 1;
  const inr = (n: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

  const checks: ComplianceCheck[] = [];

  // GST registration
  const regLimit =
    ownerType === "business" ? GST_RULES.registration.goodsNormal : GST_RULES.registration.servicesNormal;
  if (businessReceipts > regLimit) {
    checks.push({
      title: "GST registration",
      status: "action",
      detail: `Business receipts of ${inr(businessReceipts)} this FY exceed the ${inr(regLimit)} registration threshold — GST registration is compulsory if not already registered. Then file GSTR-1 (11th) and GSTR-3B (20th) monthly, or opt for QRMP.`,
    });
  } else if (businessReceipts > 0) {
    checks.push({
      title: "GST registration",
      status: "ok",
      detail: `Business receipts ${inr(businessReceipts)} are under the ${inr(regLimit)} threshold (services ₹20L / goods ₹40L in normal states). Registration is optional unless you sell inter-state goods or on e-commerce platforms.`,
    });
  }

  // Composition scheme
  if (businessReceipts > 0 && businessReceipts <= GST_RULES.composition.services && ownerType !== "salaried") {
    checks.push({
      title: "GST composition scheme",
      status: "info",
      detail: `Within ₹50 lakh (services) / ₹1.5 crore (goods) you may opt for the composition scheme — flat tax, quarterly CMP-08, annual GSTR-4 — in exchange for giving up input tax credit and inter-state sales.`,
    });
  }

  // e-invoice
  if (businessReceipts > GST_RULES.eInvoice.turnoverThreshold) {
    checks.push({
      title: "e-Invoicing (IRN)",
      status: "action",
      detail: `Turnover exceeds ₹5 crore — every B2B invoice must carry an IRN from the Invoice Registration Portal. Above ₹10 crore, invoices must be reported to the IRP within 30 days.`,
    });
  }

  // Presumptive taxation
  if (ownerType === "freelancer" && businessReceipts > 0) {
    const r = INCOME_TAX_RULES.presumptive44ADA;
    const limit = digitalShare >= r.digitalShareRequired ? r.limit : r.limitCashHeavy;
    checks.push({
      title: "Presumptive taxation (professionals)",
      status: businessReceipts <= limit ? "ok" : "action",
      detail:
        businessReceipts <= limit
          ? `Eligible: receipts ${inr(businessReceipts)} are within the ${inr(limit)} limit (digital share ${(digitalShare * 100).toFixed(0)}%). You may declare 50% (${inr(businessReceipts * 0.5)}) as income with no detailed books or audit — compare with your actual net profit before choosing.`
          : `Receipts ${inr(businessReceipts)} exceed the ${inr(limit)} presumptive limit — regular books (which you're keeping here) and possibly a tax audit apply.`,
    });
  }
  if (ownerType === "business" && businessReceipts > 0) {
    const r = INCOME_TAX_RULES.presumptive44AD;
    const limit = digitalShare >= r.digitalShareRequired ? r.limit : r.limitCashHeavy;
    checks.push({
      title: "Presumptive taxation (business)",
      status: businessReceipts <= limit ? "ok" : "action",
      detail:
        businessReceipts <= limit
          ? `Eligible: turnover ${inr(businessReceipts)} is within the ${inr(limit)} limit. Declare 6% of digital / 8% of cash turnover as deemed income without audit.`
          : `Turnover ${inr(businessReceipts)} exceeds the ${inr(limit)} limit — maintain regular books; check the ₹10 crore tax-audit threshold.`,
    });
  }

  // Tax audit
  const auditLimit =
    ownerType === "freelancer"
      ? INCOME_TAX_RULES.taxAudit44AB.professionLimit
      : INCOME_TAX_RULES.taxAudit44AB.businessLimit;
  if (businessReceipts > auditLimit) {
    checks.push({
      title: "Tax audit (44AB)",
      status: "action",
      detail: `Receipts exceed ${inr(auditLimit)} — a tax audit is likely required (unless fully covered by presumptive taxation). Audit report due 30 September, audited ITR due 31 October.`,
    });
  }

  // Advance tax
  if (businessReceipts > 0) {
    checks.push({
      title: "Advance tax",
      status: "info",
      detail: `If your total tax liability exceeds ₹10,000, pay advance tax in installments (15 Jun / 15 Sep / 15 Dec / 15 Mar). Presumptive taxpayers pay 100% by 15 March.`,
    });
  }
  if (salaryReceipts > 0 && businessReceipts === 0) {
    checks.push({
      title: "ITR for salary income",
      status: "info",
      detail: `Salary credits of ${inr(salaryReceipts)} recorded this FY. ITR-1 is due 31 July following the FY; reconcile with Form 16 and AIS before filing.`,
    });
  }

  checks.push({
    title: "Income-tax Act, 2025",
    status: "info",
    detail: INCOME_TAX_RULES.newAct,
  });

  return checks;
}

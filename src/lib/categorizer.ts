import type { MemoryRule, SuggestSource, TxnDirection } from "./types";

/**
 * Deterministic transaction categorizer.
 *
 * Priority order:
 *   1. Memory rules — ledgers the user picked before for the same payee.
 *   2. Built-in keyword rules for common Indian merchants/patterns.
 *   3. (Optional, user-triggered) AI assist via /api/categorize.
 */

// ------------------------------------------------------- payee extraction

const NOISE_TOKENS = new Set([
  "upi", "neft", "rtgs", "imps", "ach", "nach", "ecs", "pos", "atm", "vps", "ib",
  "inb", "tpt", "ft", "fdrl", "payt", "dr", "cr", "p2a", "p2m", "d", "c",
  "payment", "paymentfrom", "payment from", "transfer", "trf", "to", "from",
  "by", "ref", "utr", "no", "na", "nil", "india", "pvt", "ltd", "private",
  "limited", "llp", "axis", "hdfc", "icici", "sbi", "kotak", "yes", "idfc",
  "canara", "bank", "utib", "hdfc0", "okaxis", "okhdfcbank", "okicici", "oksbi",
  "ybl", "paytmqr", "collect", "int", "intt", "chg", "chrg", "mmt", "eaw", "nwd",
  "cash", "wdl", "sal", "mps",
]);

const looksLikeCode = (t: string) =>
  /^\d+$/.test(t) || // pure number
  /^[a-z]{4}\d{6,}$/i.test(t) || // IFSC-ish / UTR-ish
  /^[a-z0-9]{14,}$/i.test(t) || // long opaque reference
  /\d{6,}/.test(t); // token containing a long number

/**
 * Extract a human counterparty name from a bank narration.
 * Handles common UPI/NEFT/IMPS/POS narration shapes across Indian banks.
 */
export function extractPayee(narration: string): string | undefined {
  const s = narration.replace(/\s+/g, " ").trim();
  if (!s) return undefined;

  // UPI handle → the part before "@" is often the merchant (swiggy@icici).
  const handle = s.match(/([a-z0-9._-]{3,})@[a-z]{2,}/i);
  let handleName: string | undefined;
  if (handle) {
    const h = handle[1].replace(/[._-]+/g, " ").trim();
    if (h && !/^\d+$/.test(h)) handleName = h;
  }

  // Split on the separators banks use and score candidate tokens.
  const parts = s
    .split(/[\/\\|:;,_-]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  let best: string | undefined;
  for (const part of parts) {
    const cleaned = part.replace(/[^a-zA-Z ]/g, " ").replace(/\s+/g, " ").trim();
    if (!cleaned || cleaned.length < 3) continue;
    const lower = cleaned.toLowerCase();
    if (NOISE_TOKENS.has(lower)) continue;
    if (looksLikeCode(part)) continue;
    const words = lower.split(" ").filter((w) => !NOISE_TOKENS.has(w) && w.length > 1);
    if (words.length === 0) continue;
    const candidate = words.join(" ");
    if (!best || candidate.length > best.length) best = candidate;
  }

  const result = best ?? handleName;
  return result ? result.slice(0, 40) : undefined;
}

/** Normalized key used to store/lookup learned rules. */
export function memoryKey(narration: string, payee?: string): string {
  const base = payee ?? extractPayee(narration) ?? narration;
  return base
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

// -------------------------------------------------------- built-in rules

interface BuiltinRule {
  /** Case-insensitive substrings — any match triggers the rule. */
  match: string[];
  /** Restrict to a direction ("credit" = money in). */
  direction?: TxnDirection;
  ledgerId: string;
}

/** Ledger IDs refer to DEFAULT_LEDGERS in chartOfAccounts.ts. */
const BUILTIN_RULES: BuiltinRule[] = [
  // Income side
  { match: ["salary", "sal credit", "salarycredit"], direction: "credit", ledgerId: "led-salary-income" },
  { match: ["int.pd", "int pd", "interest paid", "credit interest", "int.coll", "sb int", "interest credit"], direction: "credit", ledgerId: "led-interest-income" },
  { match: ["dividend", "div warrant", "ach c- ", "nse dividend"], direction: "credit", ledgerId: "led-dividend-income" },
  { match: ["razorpay", "cashfree", "payu", "instamojo", "stripe", "paypal", "settlement"], direction: "credit", ledgerId: "led-prof-fees" },
  { match: ["upwork", "fiverr", "toptal", "freelancer.com"], direction: "credit", ledgerId: "led-prof-fees" },
  { match: ["refund", "reversal", "rev-", "cashback", "rfnd"], direction: "credit", ledgerId: "led-refunds" },

  // Food & groceries
  { match: ["swiggy", "zomato", "eatsure", "dominos", "mcdonald", "kfc", "pizza hut", "haldiram", "barbeque", "cafe coffee", "starbucks", "faasos", "eatclub"], ledgerId: "led-food" },
  { match: ["blinkit", "zepto", "bigbasket", "big basket", "grofers", "dmart", "d-mart", "instamart", "jiomart", "more retail", "reliance retail", "kirana", "nature basket"], ledgerId: "led-groceries" },

  // Shopping
  { match: ["amazon", "amzn", "flipkart", "myntra", "ajio", "meesho", "nykaa", "snapdeal", "tata cliq", "croma", "reliance digital", "decathlon", "ikea", "lifestyle", "westside", "pantaloon", "shoppers stop", "trends"], ledgerId: "led-shopping" },

  // Fuel & travel
  { match: ["hpcl", "iocl", "bpcl", "bharat petro", "hindustan petro", "indian oil", "petrol", "fuel", "shell ", "filling station", "service station"], ledgerId: "led-fuel" },
  { match: ["uber", "ola", "olacabs", "rapido", "irctc", "redbus", "makemytrip", "goibibo", "cleartrip", "yatra", "ixigo", "indigo", "6e", "air india", "vistara", "spicejet", "akasa", "fastag", "metro card", "bmtc", "best undertaking", "dtc"], ledgerId: "led-travel" },
  { match: ["oyo", "treebo", "fabhotel", "airbnb", "taj hotels", "marriott", "itc hotel"], ledgerId: "led-travel" },

  // Utilities & telecom
  { match: ["jio", "airtel", "vi", "vodafone", "bsnl", "act fibernet", "hathway", "tata play", "tatasky", "dth", "broadband"], ledgerId: "led-telecom" },
  { match: ["bescom", "msedcl", "mseb", "tneb", "tangedco", "bses", "tata power", "adani electricity", "torrent power", "uppcl", "pspcl", "electricity", "water bill", "jal board", "gas bill", "indraprastha gas", "mahanagar gas", "png bill", "lpg", "bharatgas", "hp gas", "indane"], ledgerId: "led-electricity" },

  // Subscriptions & software
  { match: ["netflix", "hotstar", "disney", "prime video", "spotify", "youtube premium", "sonyliv", "zee5", "bookmyshow", "pvr", "inox", "gaana", "wynk", "apple.com/bill", "apple services", "playstation", "steam"], ledgerId: "led-subscriptions" },
  { match: ["aws", "amazon web serv", "google cloud", "gcp", "azure", "digitalocean", "godaddy", "hostinger", "namecheap", "bigrock", "cloudflare", "vercel", "netlify", "github", "openai", "anthropic", "figma", "canva", "adobe", "microsoft 365", "zoho", "notion", "slack"], ledgerId: "led-software" },
  { match: ["google ads", "googleads", "facebook ads", "facebk", "meta platforms", "linkedin", "ads manager"], ledgerId: "led-advertising" },

  // Health, education, insurance
  { match: ["apollo", "pharmeasy", "1mg", "netmeds", "medplus", "pharmacy", "hospital", "diagnostic", "practo", "cult.fit", "cultfit", "healthifyme"], ledgerId: "led-medical" },
  { match: ["udemy", "coursera", "upgrad", "byjus", "unacademy", "vedantu", "school fee", "college fee", "tuition"], ledgerId: "led-education" },
  { match: ["lic of india", "lic premium", "licindia", "hdfc life", "icici pru", "sbi life", "max life", "bajaj allianz", "star health", "care health", "niva bupa", "acko", "digit insurance", "policybazaar", "insurance"], ledgerId: "led-insurance" },

  // Investments & EMI
  { match: ["zerodha", "groww", "upstox", "angel one", "angelone", "icclmf", "bse limited", "indian clearing", "nse clearing", "mutual fund", "sip", "mf purchase", "kuvera", "coin dcx", "coindcx", "wazirx", "smallcase", "etmoney", "paytm money"], ledgerId: "led-mf-investments" },
  { match: ["fd booking", "fixed deposit", "rd installment", "term deposit", "ppf", "sukanya", "nps trust"], ledgerId: "led-fd-investments" },
  { match: ["emi", "bajaj fin", "hdb fin", "home credit", "loan repay", "loan recovery", "housing loan", "car loan", "personal loan", "lms.", "clix capital", "moneyview", "kreditbee", "navi fin"], ledgerId: "led-loan-emi" },
  { match: ["credit card", "crcard", "cc payment", "card payment", "bbps cc", "cred club", "cred.club", "sbi card", "hdfc card", "icici card", "axis card"], ledgerId: "led-credit-card" },

  // Taxes, charges, rent
  { match: ["gst", "gstn", "cbic", "cbec"], ledgerId: "led-gst-payable" },
  { match: ["income tax", "incometax", "cbdt", "tin nsdl", "tds", "advance tax", "self assessment"], ledgerId: "led-tds" },
  { match: ["consolidated charges", "sms charges", "amc chg", "amc charges", "annual fee", "min bal", "non-maint", "chrg", "charges", "amb chrg", "debit card fee", "cheque book"], direction: "debit", ledgerId: "led-bank-charges" },
  { match: ["rent"], direction: "debit", ledgerId: "led-rent-paid" },
  { match: ["rent"], direction: "credit", ledgerId: "led-rent-received" },

  // Cash
  { match: ["atm wdl", "atm cash", "atw-", "nwd-", "atm-cash", "cash withdrawal", "cash wdl", "self chq", "by cash"], direction: "debit", ledgerId: "led-cash" },
  { match: ["cash deposit", "cdm deposit", "by cash"], direction: "credit", ledgerId: "led-cash" },

  // Donations
  { match: ["donation", "giveindia", "milaap", "ketto", "cry", "akshaya patra", "pm cares"], ledgerId: "led-donation" },
];

// --------------------------------------------------------------- suggest

export interface Suggestion {
  ledgerId: string;
  source: SuggestSource;
  confidence: number;
}

export function suggestLedger(
  narration: string,
  direction: TxnDirection,
  memoryRules: MemoryRule[],
  payee?: string
): Suggestion | undefined {
  const key = memoryKey(narration, payee);

  // 1. Learned rules (exact payee-key match, direction-aware first)
  if (key) {
    const candidates = memoryRules.filter((r) => r.key === key);
    const exact =
      candidates.find((r) => r.direction === direction) ??
      candidates.find((r) => !r.direction) ??
      candidates[0];
    if (exact) return { ledgerId: exact.ledgerId, source: "memory", confidence: 0.95 };
  }

  // 2. Built-in keyword rules
  const hay = ` ${narration.toLowerCase()} `;
  for (const rule of BUILTIN_RULES) {
    if (rule.direction && rule.direction !== direction) continue;
    if (rule.match.some((m) => keywordMatches(hay, m))) {
      return { ledgerId: rule.ledgerId, source: "rule", confidence: 0.8 };
    }
  }
  return undefined;
}

/**
 * Short single-word keywords ("vi", "emi", "sip", "gst") only match on word
 * boundaries so they can't fire inside unrelated words ("raVI kumar",
 * "prEMIum"). Longer or multi-word keywords match as plain substrings.
 */
const boundaryCache = new Map<string, RegExp>();
function keywordMatches(hay: string, keyword: string): boolean {
  const k = keyword.trim();
  if (k.length >= 6 || keyword.includes(" ") || /[^a-z0-9]/.test(k)) {
    return hay.includes(keyword);
  }
  let re = boundaryCache.get(k);
  if (!re) {
    re = new RegExp(`(?<![a-z0-9])${k}(?![a-z0-9])`);
    boundaryCache.set(k, re);
  }
  return re.test(hay);
}

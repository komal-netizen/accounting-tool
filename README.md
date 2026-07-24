# Munim — Modern Accounting for India

A fast, modern alternative to Tally for **freelancers, salaried professionals and small businesses** who need to manage their books, bank accounts and tax workings — without the slow, manual data entry Tally requires.

## The core idea

In Tally, entering a year of bank transactions means typing every line by hand. In Munim:

1. **Add your bank account** (with opening balance).
2. **Upload the bank statement** you download from net-banking — CSV, XLS, XLSX **or PDF** (including password-protected PDFs). HDFC, ICICI, SBI, Axis, Kotak and most other Indian bank formats are auto-detected (header row, day-first dates, `1,23,456.78` amounts, Dr/Cr columns). Re-uploading an overlapping statement is safe — duplicates are skipped automatically.
3. **Review at speed.** Every transaction gets a suggested ledger from a three-layer engine:
   - **Memory** — ledgers you picked before for the same payee (learned automatically),
   - **Rules** — built-in matchers for Indian merchants and narration patterns (UPI / NEFT / IMPS / POS / ATM, Swiggy, Amazon, SIPs, EMIs, GST/TDS payments, rent, salary credits, bank charges…),
   - **AI assist (optional)** — a Claude-powered pass for whatever is left, always shown as a suggestion, never auto-posted.

   Then either work in **Focus mode** — one entry at a time, `Enter` to accept, `L` to change ledger, `S` to skip — or **Bulk mode**, where a whole year of entries is grouped by suggested ledger and posted in one click.
4. **Reports fall out for free**: Trial Balance, P&L, Balance Sheet, Day Book, a **GST summary** (from GST-rated income ledgers) and an **ITR working sheet** (salary vs business receipts, expenses claimed, 44ADA presumptive comparison) — all exportable to CSV.

Double-entry is maintained underneath (receipt/payment/contra vouchers, Tally-style ledger groups), so the books are real books — not just a categorized transaction list.

The home screen is a **Gateway of Tally-style menu** — company/period panel on the left, keyboard-driven menu on the right (↑/↓ + Enter, or press the highlighted hotkey letter), so Tally users feel instantly at home.

A **Compliance & Tax** screen encodes current Indian rules (verified July 2026) and applies them to your actual books: GST 2.0 slabs (0/5/18/40 after the 22-Sep-2025 reform), registration & composition thresholds, e-invoice (₹5 crore) and e-way bill (₹50,000) rules with the 2025–26 changes, GSTR-1/3B/QRMP behaviour (hard-locked 3B, 3-year filing bar), presumptive taxation (44AD ₹3 cr / 44ADA ₹75 lakh with the 95% digital condition, as carried into the Income-tax Act 2025), tax-audit limits, TDS quick reference, and a live due-date calendar (GSTR-1/3B, advance tax, ITR, GSTR-9).

### PDF & password-protected PDF import

Indian bank statements are very often delivered as **password-protected PDFs** (locked with a PAN + date-of-birth or customer-ID style password). Munim handles them:

- Drop in a PDF and, if it's locked, you're prompted for the password. It's used **only in your browser** (via [pdf.js](https://mozilla.github.io/pdf.js/)) to open the file — never uploaded anywhere.
- A PDF has no real table structure, so Munim reconstructs the columns from the position of every text run on the page, then feeds that through the same date/amount/Dr-Cr parser used for CSV/XLS.
- Because reconstruction is best-effort, PDF imports run an automatic **running-balance reconciliation** (each row's closing balance must equal the previous balance ± the amount) and show the result, plus the usual preview, so you can confirm before posting. Scanned/image-only PDFs (no selectable text) are detected and rejected with a clear message.

CSV/XLS/XLSX from net-banking is still the most reliable path when you have the choice, so Munim nudges toward it — but PDF is there when that's all your bank gives you.

## Run it

```bash
cd accounting-app
npm install
npm run dev
```

Open http://localhost:3000. Data is stored locally in the browser (localStorage) — no signup, no server database. Use **Banking → “Try with a sample statement”** to see the whole flow with realistic data.

### Optional AI assist

Copy `.env.local.example` to `.env.local` and set `ANTHROPIC_API_KEY` to enable the ✨ AI assist button on the Review page. Everything else works without it.

## Stack

Next.js 14 (App Router) · TypeScript · Tailwind CSS · Zustand (localStorage persistence) · SheetJS (XLS/XLSX parsing) · Anthropic SDK (optional AI categorization).

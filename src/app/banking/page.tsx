"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { EmptyState, Modal, PageHeader } from "@/components/ui";
import { fmtDate, fmtINR } from "@/lib/format";
import { parseStatementFile } from "@/lib/parser";
import { computeBalances } from "@/lib/reports";
import { sampleStatementRows } from "@/lib/sampleData";
import { useHydrated, useMunim } from "@/lib/store";
import type { ParseResult } from "@/lib/types";

export default function BankingPage() {
  const hydrated = useHydrated();
  const { ledgers, vouchers, imports, pending, addLedger, importStatement } = useMunim();

  const bankLedgers = ledgers.filter((l) => l.isBank);
  const balances = useMemo(() => computeBalances(ledgers, vouchers), [ledgers, vouchers]);

  const [showAddBank, setShowAddBank] = useState(false);
  const [selectedBank, setSelectedBank] = useState<string>("");
  const [parseResult, setParseResult] = useState<(ParseResult & { fileName: string }) | null>(null);
  const [importSummary, setImportSummary] = useState<{ added: number; duplicates: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pdfPending, setPdfPending] = useState<{ file: File; wrongTry: boolean } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeBank = selectedBank || bankLedgers[0]?.id || "";

  async function handleFile(file: File, password?: string) {
    setBusy(true);
    setImportSummary(null);
    const result = await parseStatementFile(file, password);
    setBusy(false);
    if (result.needsPassword) {
      setPdfPending({ file, wrongTry: !!result.passwordIncorrect });
      return;
    }
    setPdfPending(null);
    setParseResult({ ...result, fileName: file.name });
  }

  function confirmImport() {
    if (!parseResult || !activeBank || parseResult.rows.length === 0) return;
    const { added, duplicates } = importStatement(
      parseResult.fileName,
      activeBank,
      parseResult.rows
    );
    setParseResult(null);
    setImportSummary({ added, duplicates });
  }

  function trySample() {
    if (!activeBank) return;
    const { added, duplicates } = importStatement(
      "sample-statement.csv",
      activeBank,
      sampleStatementRows()
    );
    setImportSummary({ added, duplicates });
  }

  const pendingByImport = useMemo(() => {
    const m = new Map<string, { pending: number; posted: number }>();
    for (const p of pending) {
      const e = m.get(p.importId) ?? { pending: 0, posted: 0 };
      if (p.status === "pending") e.pending++;
      if (p.status === "posted") e.posted++;
      m.set(p.importId, e);
    }
    return m;
  }, [pending]);

  if (!hydrated) return <div className="p-8 text-sm text-slate-400">Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Banking & Import"
        subtitle="Upload a bank statement — entries are read, matched to ledgers, and queued for one-tap review."
        actions={
          <button className="btn-primary" onClick={() => setShowAddBank(true)}>
            + Add bank account
          </button>
        }
      />

      {/* Bank accounts */}
      {bankLedgers.length === 0 ? (
        <EmptyState
          title="Add your bank account first"
          hint="Create the bank account ledger (with its opening balance), then upload statements downloaded from net-banking as CSV, XLS or XLSX. HDFC, ICICI, SBI, Axis, Kotak and most other Indian bank formats are detected automatically."
          action={
            <button className="btn-primary" onClick={() => setShowAddBank(true)}>
              + Add bank account
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {bankLedgers.map((l) => (
            <button
              key={l.id}
              onClick={() => setSelectedBank(l.id)}
              className={`card p-5 text-left transition-shadow hover:shadow-md ${
                activeBank === l.id ? "ring-2 ring-brand-500" : ""
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold">{l.name}</div>
                  <div className="text-xs text-slate-400">
                    {l.bankName}
                    {l.accountNumber ? ` · ••${l.accountNumber.slice(-4)}` : ""}
                  </div>
                </div>
                {activeBank === l.id && (
                  <span className="chip bg-brand-100 text-brand-700">selected</span>
                )}
              </div>
              <div className="mt-3 text-xl font-bold">{fmtINR(balances.get(l.id)?.balance ?? 0)}</div>
              <div className="text-xs text-slate-400">book balance</div>
            </button>
          ))}
        </div>
      )}

      {/* Upload zone */}
      {bankLedgers.length > 0 && (
        <div
          className={`card mt-6 border-2 border-dashed p-8 text-center transition-colors ${
            dragOver ? "border-brand-500 bg-brand-50" : "border-slate-300"
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFile(f);
          }}
        >
          <div className="text-3xl">⬆</div>
          <h2 className="mt-2 font-semibold">
            Drop your bank statement here{" "}
            <span className="font-normal text-slate-500">
              (importing into{" "}
              <b>{bankLedgers.find((l) => l.id === activeBank)?.name}</b>)
            </span>
          </h2>
          <p className="mx-auto mt-1 max-w-xl text-sm text-slate-500">
            CSV, XLS and XLSX exports from net-banking are most reliable. PDF statements are also
            supported, including password-protected ones — you'll be asked for the password, and
            you'll always see a preview to check before anything is imported.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              className="btn-primary"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              {busy ? "Reading…" : "Choose file"}
            </button>
            <button className="btn-secondary" onClick={trySample}>
              Try with a sample statement
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt,.xls,.xlsx,.xlsb,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = "";
            }}
          />
        </div>
      )}

      {importSummary && (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4">
          <div className="text-sm text-emerald-900">
            <b>{importSummary.added}</b> entries imported
            {importSummary.duplicates > 0 && (
              <> · {importSummary.duplicates} duplicates skipped automatically</>
            )}
            . Suggested ledgers are ready.
          </div>
          <Link href="/review" className="btn-primary">
            Review entries →
          </Link>
        </div>
      )}

      {/* Import history */}
      {imports.length > 0 && (
        <div className="card mt-6 overflow-x-auto p-5">
          <h2 className="mb-3 font-semibold">Import history</h2>
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="th">File</th>
                <th className="th">Account</th>
                <th className="th">Period</th>
                <th className="th">Rows</th>
                <th className="th">Status</th>
              </tr>
            </thead>
            <tbody>
              {imports.map((b) => {
                const stats = pendingByImport.get(b.id) ?? { pending: 0, posted: 0 };
                return (
                  <tr key={b.id} className="border-b border-slate-50">
                    <td className="td font-medium">{b.fileName}</td>
                    <td className="td">
                      {ledgers.find((l) => l.id === b.bankLedgerId)?.name ?? "—"}
                    </td>
                    <td className="td whitespace-nowrap">
                      {b.fromDate ? `${fmtDate(b.fromDate)} – ${b.toDate ? fmtDate(b.toDate) : ""}` : "—"}
                    </td>
                    <td className="td">
                      {b.rowCount}
                      {b.duplicateCount > 0 && (
                        <span className="text-xs text-slate-400"> (+{b.duplicateCount} dup)</span>
                      )}
                    </td>
                    <td className="td">
                      {stats.pending > 0 ? (
                        <Link href="/review" className="chip bg-amber-100 font-medium text-amber-800 hover:bg-amber-200">
                          {stats.pending} to review
                        </Link>
                      ) : (
                        <span className="chip bg-emerald-100 text-emerald-800">done</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Parse preview modal */}
      {parseResult && (
        <Modal title={`Preview — ${parseResult.fileName}`} onClose={() => setParseResult(null)} wide>
          {parseResult.fromPdf && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-4 py-2 text-xs font-medium text-sky-800">
              📄 Extracted from PDF — check every row below carefully before importing.
            </div>
          )}
          {parseResult.warnings.map((w, i) => (
            <div key={i} className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {w}
            </div>
          ))}
          {parseResult.rows.length > 0 && (
            <>
              <div className="mb-3 text-sm text-slate-600">
                Found <b>{parseResult.rows.length}</b> transactions
                {parseResult.skipped > 0 && <> · {parseResult.skipped} non-transaction rows ignored</>}
                {" · "}
                {fmtDate(parseResult.rows[0].date)} to{" "}
                {fmtDate(parseResult.rows[parseResult.rows.length - 1].date)}
              </div>
              <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200">
                <table className="w-full">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      <th className="th">Date</th>
                      <th className="th">Narration</th>
                      <th className="th text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parseResult.rows.slice(0, 100).map((r, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="td whitespace-nowrap">{fmtDate(r.date)}</td>
                        <td className="td max-w-md truncate" title={r.narration}>
                          {r.narration}
                        </td>
                        <td
                          className={`td whitespace-nowrap text-right font-medium ${
                            r.direction === "credit" ? "text-emerald-600" : "text-rose-500"
                          }`}
                        >
                          {r.direction === "credit" ? "+" : "−"}
                          {fmtINR(r.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {parseResult.rows.length > 100 && (
                  <div className="px-3 py-2 text-center text-xs text-slate-400">
                    …and {parseResult.rows.length - 100} more
                  </div>
                )}
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button className="btn-secondary" onClick={() => setParseResult(null)}>
                  Cancel
                </button>
                <button className="btn-primary" onClick={confirmImport}>
                  Import {parseResult.rows.length} entries
                </button>
              </div>
            </>
          )}
          {parseResult.rows.length === 0 && (
            <div className="flex justify-end">
              <button className="btn-secondary" onClick={() => setParseResult(null)}>
                Close
              </button>
            </div>
          )}
        </Modal>
      )}

      {pdfPending && (
        <PdfPasswordModal
          fileName={pdfPending.file.name}
          wrongTry={pdfPending.wrongTry}
          busy={busy}
          onCancel={() => setPdfPending(null)}
          onSubmit={(password) => void handleFile(pdfPending.file, password)}
        />
      )}

      {showAddBank && (
        <AddBankModal
          onClose={() => setShowAddBank(false)}
          onCreate={(input) => {
            const l = addLedger({
              name: input.name,
              groupId: "grp-bank",
              openingBalance: input.openingBalance,
              isBank: true,
              bankName: input.bankName,
              accountNumber: input.accountNumber,
            });
            setSelectedBank(l.id);
            setShowAddBank(false);
          }}
        />
      )}
    </div>
  );
}

function PdfPasswordModal({
  fileName,
  wrongTry,
  busy,
  onCancel,
  onSubmit,
}: {
  fileName: string;
  wrongTry: boolean;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (password: string) => void;
}) {
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);

  return (
    <Modal title="Password-protected PDF" onClose={onCancel}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          <b className="break-all">{fileName}</b> is locked. Indian bank statements are usually
          protected with your <b>PAN + date of birth</b>, your <b>customer/account ID</b>, or a
          combination the bank emailed you — check the download page or email for the exact
          format your bank uses.
        </p>
        {wrongTry && (
          <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            That password didn't work — please try again.
          </div>
        )}
        <div>
          <label className="label">PDF password</label>
          <div className="flex gap-2">
            <input
              className="input"
              type={reveal ? "text" : "password"}
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && password && onSubmit(password)}
            />
            <button
              type="button"
              className="btn-secondary shrink-0"
              onClick={() => setReveal((v) => !v)}
              tabIndex={-1}
            >
              {reveal ? "Hide" : "Show"}
            </button>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            className="btn-primary"
            disabled={!password || busy}
            onClick={() => onSubmit(password)}
          >
            {busy ? "Unlocking…" : "Unlock & preview"}
          </button>
        </div>
        <p className="text-xs text-slate-400">
          The password is only used in your browser to open the file — it's never sent anywhere.
        </p>
      </div>
    </Modal>
  );
}

function AddBankModal({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (v: { name: string; bankName: string; accountNumber: string; openingBalance: number }) => void;
}) {
  const [name, setName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [opening, setOpening] = useState("");

  return (
    <Modal title="Add bank account" onClose={onClose}>
      <div className="space-y-4">
        <div>
          <label className="label">Account name *</label>
          <input
            className="input"
            placeholder="e.g. HDFC Savings, ICICI Current"
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Bank</label>
            <input
              className="input"
              placeholder="HDFC Bank"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Account no. (optional)</label>
            <input
              className="input"
              placeholder="XXXXXX1234"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Opening balance (₹)</label>
          <input
            className="input"
            type="number"
            placeholder="0"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
          />
          <p className="mt-1 text-xs text-slate-400">
            Balance in the account on the day your books start (e.g. 1 April).
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            disabled={!name.trim()}
            onClick={() =>
              onCreate({
                name: name.trim(),
                bankName: bankName.trim(),
                accountNumber: accountNumber.trim(),
                openingBalance: parseFloat(opening) || 0,
              })
            }
          >
            Create account
          </button>
        </div>
      </div>
    </Modal>
  );
}

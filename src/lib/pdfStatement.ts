"use client";

/**
 * PDF bank statement extraction.
 *
 * Indian banks routinely export statements as password-protected PDFs
 * (usually PAN + date-of-birth, or the account/customer ID — see the hint
 * shown in the password prompt). A PDF has no real table structure, only
 * text positioned on a page, so this module:
 *
 *   1. Opens the PDF with pdf.js (prompting for a password when required),
 *   2. reads every text run's page/x/y position,
 *   3. groups runs into rows by y-coordinate, merges runs that are only a
 *      hair's-width apart into single cells (handles a word being split
 *      across two internal text runs),
 *   4. clusters cell x-positions across the whole document into column
 *      bins (real bank-statement columns repeat at the same x on every
 *      row), and
 *   5. hands the resulting grid to the exact same parseGrid() used for
 *      CSV/XLS, so header detection and date/amount parsing are identical
 *      across every file format.
 *
 * This reconstruction is inherently best-effort — there is no ground
 * truth for "where a column starts" in a PDF the way there is in a real
 * spreadsheet. Callers MUST keep showing the import preview before
 * posting anything, and should surface runningBalanceCheck() as an extra
 * confidence signal.
 */

export class PdfPasswordRequiredError extends Error {
  /** True if a password was already tried and rejected (vs. never asked). */
  constructor(public wasIncorrect: boolean) {
    super(wasIncorrect ? "Incorrect PDF password" : "PDF password required");
    this.name = "PdfPasswordRequiredError";
  }
}

export class PdfNoTextError extends Error {
  constructor() {
    super("No extractable text in PDF");
    this.name = "PdfNoTextError";
  }
}

interface RawItem {
  str: string;
  x: number;
  y: number;
  width: number;
  page: number;
}

interface Chunk {
  text: string;
  x: number;
  xEnd: number;
}

// Must match the exact pdfjs-dist version in package.json — pdf.js hard-fails
// if the API and worker versions differ. The file is a static copy of
// node_modules/pdfjs-dist/build/pdf.worker.min.mjs, re-copy it whenever the
// pdfjs-dist dependency is upgraded.
const WORKER_SRC = "/pdfjs/pdf.worker.min.mjs";

async function openPdf(file: File, password?: string) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = WORKER_SRC;
  const buf = await file.arrayBuffer();
  try {
    const task = pdfjs.getDocument({ data: new Uint8Array(buf), password });
    return await task.promise;
  } catch (err) {
    if (err instanceof Error && err.name === "PasswordException") {
      // pdf.js PasswordResponses: 1 = NEED_PASSWORD (none supplied yet),
      // 2 = INCORRECT_PASSWORD (a wrong one was supplied).
      const code = (err as Error & { code?: number }).code;
      throw new PdfPasswordRequiredError(code === 2);
    }
    throw err;
  }
}

async function extractRawItems(pdf: {
  numPages: number;
  getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: unknown[] }> }>;
}): Promise<RawItem[]> {
  const items: RawItem[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    for (const raw of content.items) {
      const it = raw as { str?: string; transform?: number[]; width?: number };
      const str = it.str ?? "";
      if (!str.trim() || !it.transform) continue;
      items.push({
        str,
        x: it.transform[4],
        y: it.transform[5],
        width: it.width ?? str.length * 4,
        page: p,
      });
    }
  }
  return items;
}

/** Group text runs into visual rows: same page, y within tolerance. */
function groupRows(items: RawItem[], yTolerance = 3): RawItem[][] {
  const sorted = [...items].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const rows: RawItem[][] = [];
  for (const it of sorted) {
    const last = rows[rows.length - 1];
    if (last && last[0].page === it.page && Math.abs(last[0].y - it.y) <= yTolerance) {
      last.push(it);
    } else {
      rows.push([it]);
    }
  }
  for (const row of rows) row.sort((a, b) => a.x - b.x);
  return rows;
}

/** Glue text runs that are touching/near-touching into one cell's text. */
function mergeAdjacent(row: RawItem[], mergeGap = 3): Chunk[] {
  const chunks: Chunk[] = [];
  for (const it of row) {
    const xEnd = it.x + it.width;
    const last = chunks[chunks.length - 1];
    if (last && it.x - last.xEnd <= mergeGap) {
      last.text += it.str;
      last.xEnd = Math.max(last.xEnd, xEnd);
    } else {
      chunks.push({ text: it.str, x: it.x, xEnd });
    }
  }
  return chunks;
}

/**
 * Cluster cell x-start positions across every row into column bins. Real
 * statement columns repeat at (almost) the same x on every row, so a gap
 * this size reliably separates two genuine columns while tolerating minor
 * jitter or a word split within one cell.
 */
function buildColumnBins(rowsOfChunks: Chunk[][], gap = 18): number[] {
  const xs = rowsOfChunks
    .flatMap((r) => r.map((c) => c.x))
    .sort((a, b) => a - b);
  const bins: number[] = [];
  for (const x of xs) {
    if (bins.length === 0 || x - bins[bins.length - 1] > gap) bins.push(x);
  }
  return bins;
}

function assignToBins(rowsOfChunks: Chunk[][], bins: number[]): string[][] {
  return rowsOfChunks.map((chunks) => {
    const cells = new Array(bins.length).fill("");
    for (const c of chunks) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < bins.length; i++) {
        const dist = Math.abs(bins[i] - c.x);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      cells[bestIdx] = cells[bestIdx] ? `${cells[bestIdx]} ${c.text}`.trim() : c.text;
    }
    return cells.map((c) => c.trim());
  });
}

/**
 * Extract a CSV/XLS-style grid of cells from a (possibly encrypted) PDF.
 * Throws PdfPasswordRequiredError if a password is needed/wrong, or
 * PdfNoTextError if the PDF has no selectable text (a scanned image).
 */
export async function extractPdfGrid(file: File, password?: string): Promise<string[][]> {
  const pdf = await openPdf(file, password);
  const items = await extractRawItems(pdf);
  if (items.length === 0) throw new PdfNoTextError();
  const rows = groupRows(items);
  const rowsOfChunks = rows.map((r) => mergeAdjacent(r));
  const bins = buildColumnBins(rowsOfChunks);
  return assignToBins(rowsOfChunks, bins);
}

/**
 * Week 6 (21 Dec 2026): reading bank statement CSVs in the browser.
 *
 * Indian bank exports differ: some have one signed Amount column, most
 * have separate Debit/Withdrawal and Credit/Deposit columns, dates are
 * usually DD/MM/YYYY (or "01-Dec-2026"), amounts carry commas and
 * sometimes "Dr"/"Cr", and there are often a few lines of account
 * details above the real header. This module finds the header, guesses
 * the column mapping (the user can change it), and turns each line
 * into { date, name, amount } with a reason when it cannot.
 *
 * Pure functions with no React, so node --test covers them.
 */

export type DateOrder = "dmy" | "mdy" | "ymd";

export interface ColumnMapping {
  date: number;
  description: number;
  /** One signed amount column, or -1 when debit/credit are used. */
  amount: number;
  debit: number;
  credit: number;
  dateOrder: DateOrder;
  /** For a single amount column: true when positive means money OUT. */
  positiveIsSpending: boolean;
}

export interface ParsedRow {
  line: number;
  date: string;
  name: string;
  amount: number;
}

export interface SkippedRow {
  line: number;
  reason: string;
}

/** Split CSV text into rows of cells (quotes, "" escapes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim()));
}

const HEADER_WORDS = {
  date: /^(txn |transaction |value |posting )?date$|^date\b/i,
  description: /narration|description|particulars|details|remarks|merchant/i,
  debit: /debit|withdrawal|\bdr\b|paid out|money out/i,
  credit: /credit|deposit|\bcr\b|paid in|money in/i,
  amount: /amount|\bamt\b/i,
};

/** Index of the header row: the first row naming a date and a description. */
export function findHeaderRow(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 30); i += 1) {
    const cells = rows[i] ?? [];
    if (
      cells.some((c) => HEADER_WORDS.date.test(c)) &&
      cells.some((c) => HEADER_WORDS.description.test(c))
    )
      return i;
  }
  return 0;
}

/** Best guess at which column is which. */
export function guessMapping(
  header: string[],
  sample: string[][],
): ColumnMapping {
  const find = (re: RegExp, skip: number[] = []) =>
    header.findIndex((cell, index) => re.test(cell) && !skip.includes(index));
  const date = find(HEADER_WORDS.date);
  const description = find(HEADER_WORDS.description);
  const debit = find(HEADER_WORDS.debit, [date, description]);
  const credit = find(HEADER_WORDS.credit, [date, description, debit]);
  const amount =
    debit >= 0 && credit >= 0
      ? -1
      : find(HEADER_WORDS.amount, [date, description, debit, credit]);
  const dates = sample.map((r) => r[date] ?? "").filter(Boolean);
  return {
    date,
    description,
    amount,
    debit: amount === -1 ? debit : -1,
    credit: amount === -1 ? credit : -1,
    dateOrder: guessDateOrder(dates),
    positiveIsSpending: false,
  };
}

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

/** DD/MM unless a sample proves otherwise (a first part over 12 is a day). */
export function guessDateOrder(samples: string[]): DateOrder {
  for (const s of samples) {
    if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(s)) return "ymd";
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(s);
    if (m && Number(m[2]) > 12) return "mdy";
  }
  return "dmy";
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A bank date as YYYY-MM-DD, or null. */
export function parseBankDate(value: string, order: DateOrder): string | null {
  const text = value
    .trim()
    .replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[AP]M)?$/i, "");
  let y: number, m: number, d: number;
  const named = /^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ,]+(\d{2,4})$/.exec(
    text,
  );
  const numeric = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})$/.exec(text);
  if (named) {
    d = Number(named[1]);
    m = MONTHS.indexOf((named[2] ?? "").toLowerCase()) + 1;
    y = Number(named[3]);
  } else if (numeric) {
    const [a = 0, b = 0, c = 0] = numeric.slice(1).map(Number);
    if (order === "ymd" || (numeric[1] ?? "").length === 4)
      [y, m, d] = [a, b, c];
    else if (order === "mdy") [m, d, y] = [a, b, c];
    else [d, m, y] = [a, b, c];
  } else return null;
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    m < 1 ||
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  )
    return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** "1,23,456.78", "₹ 250", "(500)", "500 Dr" → number; "" or junk → null. */
export function parseBankAmount(value: string): number | null {
  let text = value.trim();
  if (!text || text === "-") return null;
  let sign = 1;
  if (/^\(.*\)$/.test(text)) {
    sign = -1;
    text = text.slice(1, -1);
  }
  if (/\bdr\.?$/i.test(text)) {
    sign = -1;
    text = text.replace(/\bdr\.?$/i, "");
  } else text = text.replace(/\bcr\.?$/i, "");
  text = text.replace(/[₹,\s]|INR|Rs\.?/gi, "");
  if (text.startsWith("-")) {
    sign = -sign;
    text = text.slice(1);
  } else if (text.startsWith("+")) text = text.slice(1);
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text) * sign;
  return Number.isFinite(amount) ? amount : null;
}

/** Turn data rows into transactions using the mapping. */
export function toTransactions(
  rows: string[][],
  mapping: ColumnMapping,
  firstLine: number,
): { rows: ParsedRow[]; skipped: SkippedRow[] } {
  const out: ParsedRow[] = [];
  const skipped: SkippedRow[] = [];
  rows.forEach((cells, index) => {
    const line = firstLine + index;
    if (cells.every((c) => c === "")) return;
    const date = parseBankDate(cells[mapping.date] ?? "", mapping.dateOrder);
    if (!date) {
      skipped.push({ line, reason: "No readable date" });
      return;
    }
    const name = (cells[mapping.description] ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    if (!name) {
      skipped.push({ line, reason: "No description" });
      return;
    }
    let amount: number | null;
    if (mapping.amount >= 0) {
      amount = parseBankAmount(cells[mapping.amount] ?? "");
      if (amount !== null && mapping.positiveIsSpending) amount = -amount;
    } else {
      const debit = parseBankAmount(cells[mapping.debit] ?? "");
      const credit = parseBankAmount(cells[mapping.credit] ?? "");
      amount =
        debit && Math.abs(debit) > 0
          ? -Math.abs(debit)
          : credit && Math.abs(credit) > 0
            ? Math.abs(credit)
            : null;
    }
    if (amount === null || amount === 0) {
      skipped.push({ line, reason: "No amount" });
      return;
    }
    out.push({ line, date, name, amount: Math.round(amount * 100) / 100 });
  });
  return { rows: out, skipped };
}

// Week 6 (21 Dec 2026): reading bank CSVs in the browser. All sample
// statements below are invented.
import assert from "node:assert/strict";
import test from "node:test";
import {
  findHeaderRow,
  guessMapping,
  parseBankAmount,
  parseBankDate,
  parseCsv,
  toTransactions,
} from "../lib/csv-import.ts";

const read = (csv) => {
  const rows = parseCsv(csv);
  const h = findHeaderRow(rows);
  const data = rows.slice(h + 1);
  const mapping = guessMapping(rows[h], data.slice(0, 20));
  return { mapping, ...toTransactions(data, mapping, h + 2) };
};

test("CSV cells: quotes, escaped quotes, commas inside, CRLF, BOM", () => {
  assert.deepEqual(parseCsv('\uFEFFa,"b, c","say ""hi"""\r\n1,2,3\n'), [
    ["a", "b, c", 'say "hi"'],
    ["1", "2", "3"],
  ]);
});

test("debit/credit layout with account details above the header", () => {
  const csv = [
    "Account Name,TEST USER",
    "Account Number,XXXXXXXX1234",
    "",
    "Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance",
    '01/12/26,UPI-SWIGGY-ORDER,0001,01/12/26,"1,250.50",,"48,749.50"',
    "03/12/26,NEFT SALARY CREDIT,0002,03/12/26,,50000.00,98749.50",
    ",OPENING BALANCE,,,,,",
  ].join("\n");
  const { mapping, rows, skipped } = read(csv);
  assert.equal(mapping.amount, -1);
  assert.equal(mapping.debit, 4);
  assert.equal(mapping.credit, 5);
  assert.deepEqual(rows, [
    { line: 5, date: "2026-12-01", name: "UPI-SWIGGY-ORDER", amount: -1250.5 },
    { line: 6, date: "2026-12-03", name: "NEFT SALARY CREDIT", amount: 50000 },
  ]);
  assert.deepEqual(skipped, [{ line: 7, reason: "No readable date" }]);
});

test("named-month dates and Debit/Credit headers", () => {
  const csv = [
    "Txn Date,Value Date,Description,Ref No./Cheque No.,Debit,Credit,Balance",
    "2 Dec 2026,2 Dec 2026,BY TRANSFER-RENT,,15000,,1000",
    "15-Dec-2026,15-Dec-2026,INTEREST,,,12.40,1012.40",
  ].join("\n");
  const { rows } = read(csv);
  assert.deepEqual(
    rows.map((r) => [r.date, r.amount]),
    [
      ["2026-12-02", -15000],
      ["2026-12-15", 12.4],
    ],
  );
});

test("one signed amount column, and the spending-is-positive switch", () => {
  const csv =
    "Date,Description,Amount\n2026-12-05,Coffee,-120\n2026-12-06,Refund,300\n";
  const first = read(csv);
  assert.equal(first.mapping.dateOrder, "ymd");
  assert.deepEqual(
    first.rows.map((r) => r.amount),
    [-120, 300],
  );
  const rows = parseCsv(csv).slice(1);
  const flipped = toTransactions(
    rows,
    { ...first.mapping, positiveIsSpending: true },
    2,
  );
  assert.deepEqual(
    flipped.rows.map((r) => r.amount),
    [120, -300],
  );
});

test("dates: DD/MM by default, MM/DD only when proven, impossible dates rejected", () => {
  assert.equal(parseBankDate("05/12/2026", "dmy"), "2026-12-05");
  assert.equal(parseBankDate("12/05/2026", "mdy"), "2026-12-05");
  assert.equal(parseBankDate("31/02/2026", "dmy"), null);
  assert.equal(parseBankDate("05-12-2026 10:30:00", "dmy"), "2026-12-05");
  assert.equal(parseBankDate("1 Jan 27", "dmy"), "2027-01-01");
  assert.equal(parseBankDate("Opening balance", "dmy"), null);
});

test("amounts: Indian commas, rupee sign, brackets, Dr/Cr", () => {
  assert.equal(parseBankAmount("1,23,456.78"), 123456.78);
  assert.equal(parseBankAmount("₹ 250"), 250);
  assert.equal(parseBankAmount("Rs. 99.5"), 99.5);
  assert.equal(parseBankAmount("(500)"), -500);
  assert.equal(parseBankAmount("500 Dr"), -500);
  assert.equal(parseBankAmount("500 Cr"), 500);
  assert.equal(parseBankAmount(""), null);
  assert.equal(parseBankAmount("12.345"), null);
  assert.equal(parseBankAmount("abc"), null);
});

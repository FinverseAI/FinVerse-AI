"use client";

/**
 * Week 6 (21 Dec 2026): import transactions from a bank CSV.
 *
 * 1. Choose a file. It is read here in the browser; the file itself is
 *    never uploaded, only the rows the user confirms.
 * 2. Check the columns FinVerse guessed (date, description, amount or
 *    debit/credit, date order) and change them if needed.
 * 3. Preview, then import. The server applies categorisation rules,
 *    skips rows already in FinVerse, and imports nothing if any row is
 *    invalid.
 */
import { useMemo, useState } from "react";
import { FvDialog, FvDialogActions } from "../../components/fv-dialog";
import {
  findHeaderRow,
  guessMapping,
  parseCsv,
  toTransactions,
  type ColumnMapping,
  type DateOrder,
} from "../../lib/csv-import";
import { notifyChanged } from "../../lib/activity-sync";
import { Money } from "../../lib/money";

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 1000;

type Sheet = { header: string[]; data: string[][]; firstLine: number };

const select =
  "mt-1 min-h-11 w-full rounded-xl border border-fv-hairline bg-fv-paper px-3 text-sm text-fv-ink";

export function ImportCsvDialog({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const [fileName, setFileName] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rowErrors, setRowErrors] = useState<
    { row: number; message: string }[]
  >([]);
  const [result, setResult] = useState<string>("");

  const parsed = useMemo(
    () =>
      sheet && mapping
        ? toTransactions(sheet.data, mapping, sheet.firstLine)
        : null,
    [sheet, mapping],
  );
  const totals = useMemo(() => {
    const rows = parsed?.rows ?? [];
    return {
      in: rows.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0),
      out: rows.filter((r) => r.amount < 0).reduce((s, r) => s - r.amount, 0),
    };
  }, [parsed]);

  async function chooseFile(file: File | undefined) {
    setError("");
    setResult("");
    setRowErrors([]);
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError("That file is over 2 MB. Export a shorter date range.");
      return;
    }
    const rows = parseCsv(await file.text());
    const headerIndex = findHeaderRow(rows);
    const header = rows[headerIndex] ?? [];
    const data = rows.slice(headerIndex + 1);
    if (header.length < 2 || data.length === 0) {
      setError("This doesn't look like a CSV statement with a header row.");
      return;
    }
    setFileName(file.name);
    setSheet({ header, data, firstLine: headerIndex + 2 });
    setMapping(guessMapping(header, data.slice(0, 30)));
  }

  function setColumn(field: keyof ColumnMapping, value: number) {
    setMapping((m) => (m ? { ...m, [field]: value } : m));
  }

  async function importRows() {
    if (!parsed || parsed.rows.length === 0) return;
    setBusy(true);
    setError("");
    setRowErrors([]);
    try {
      const response = await fetch("/api/transactions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          rows: parsed.rows.map(({ date, name, amount }) => ({
            date,
            name,
            amount,
          })),
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        message?: unknown;
        errors?: { row: number; message: string }[];
        imported?: number;
        duplicates?: number;
        rulesApplied?: number;
      } | null;
      if (!response.ok) {
        setError(
          typeof body?.message === "string"
            ? body.message
            : "Import failed. Please try again.",
        );
        if (Array.isArray(body?.errors)) {
          // Server rows are 1-based positions in what we sent; map them
          // back to the line in the file.
          setRowErrors(
            body.errors.map((e) => ({
              row: parsed.rows[e.row - 1]?.line ?? e.row,
              message: e.message,
            })),
          );
        }
        setBusy(false);
        return;
      }
      notifyChanged(["transactions", "dashboard", "readiness"]);
      onImported();
      const parts = [
        `Imported ${body?.imported ?? 0} transaction${body?.imported === 1 ? "" : "s"}.`,
      ];
      if (body?.duplicates)
        parts.push(`${body.duplicates} already in FinVerse, skipped.`);
      if (body?.rulesApplied)
        parts.push(
          `Your categorisation rules set ${body.rulesApplied} categories.`,
        );
      setResult(parts.join(" "));
      setBusy(false);
    } catch {
      setError("Couldn't reach FinVerse. Check your connection and retry.");
      setBusy(false);
    }
  }

  const columnOptions = (sheet?.header ?? []).map((name, index) => (
    <option key={index} value={index}>
      {name || `Column ${index + 1}`}
    </option>
  ));
  const tooMany = (parsed?.rows.length ?? 0) > MAX_ROWS;
  const canImport = !!parsed && parsed.rows.length > 0 && !tooMany && !result;

  return (
    <FvDialog
      eyebrow="Import"
      title="Import from a bank CSV"
      onClose={onClose}
      busy={busy}
      footer={
        result ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="fv-on-volt inline-flex min-h-11 items-center rounded-full bg-fv-volt px-5 text-sm font-bold"
            >
              Done
            </button>
          </div>
        ) : (
          <FvDialogActions
            onCancel={onClose}
            primaryLabel={
              parsed ? `Import ${parsed.rows.length} transactions` : "Import"
            }
            onPrimary={() => void importRows()}
            primaryDisabled={!canImport}
            busy={busy}
          />
        )
      }
    >
      <div className="space-y-4 text-sm">
        <div>
          <label htmlFor="csv-file" className="font-semibold text-fv-ink">
            Statement file (.csv)
          </label>
          <input
            id="csv-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => void chooseFile(event.target.files?.[0])}
            className="mt-1 block w-full text-sm text-fv-ink file:mr-3 file:min-h-11 file:rounded-full file:border file:border-fv-hairline file:bg-fv-paper file:px-4 file:text-sm file:font-semibold"
          />
          <p className="mt-1 text-xs text-fv-muted">
            Download a CSV from your bank&apos;s website. The file stays on this
            device; only the rows you import are sent.
          </p>
        </div>

        {sheet && mapping && (
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-1 font-semibold text-fv-ink">
              Columns in {fileName}
            </legend>
            <label className="text-fv-muted">
              Date
              <select
                className={select}
                value={mapping.date}
                onChange={(e) => setColumn("date", Number(e.target.value))}
              >
                {columnOptions}
              </select>
            </label>
            <label className="text-fv-muted">
              Date format
              <select
                className={select}
                value={mapping.dateOrder}
                onChange={(e) =>
                  setMapping({
                    ...mapping,
                    dateOrder: e.target.value as DateOrder,
                  })
                }
              >
                <option value="dmy">Day / month / year</option>
                <option value="mdy">Month / day / year</option>
                <option value="ymd">Year-month-day</option>
              </select>
            </label>
            <label className="text-fv-muted sm:col-span-2">
              Description
              <select
                className={select}
                value={mapping.description}
                onChange={(e) =>
                  setColumn("description", Number(e.target.value))
                }
              >
                {columnOptions}
              </select>
            </label>
            <label className="text-fv-muted sm:col-span-2">
              Amounts are in
              <select
                className={select}
                value={mapping.amount >= 0 ? "single" : "split"}
                onChange={(e) =>
                  setMapping(
                    e.target.value === "single"
                      ? {
                          ...mapping,
                          amount: Math.max(0, mapping.debit, mapping.credit),
                          debit: -1,
                          credit: -1,
                        }
                      : {
                          ...mapping,
                          amount: -1,
                          debit: Math.max(0, mapping.amount),
                          credit: Math.max(0, mapping.amount),
                        },
                  )
                }
              >
                <option value="split">Separate debit and credit columns</option>
                <option value="single">One amount column</option>
              </select>
            </label>
            {mapping.amount >= 0 ? (
              <>
                <label className="text-fv-muted">
                  Amount
                  <select
                    className={select}
                    value={mapping.amount}
                    onChange={(e) =>
                      setColumn("amount", Number(e.target.value))
                    }
                  >
                    {columnOptions}
                  </select>
                </label>
                <label className="flex min-h-11 items-center gap-2 self-end text-fv-ink">
                  <input
                    type="checkbox"
                    checked={mapping.positiveIsSpending}
                    onChange={(e) =>
                      setMapping({
                        ...mapping,
                        positiveIsSpending: e.target.checked,
                      })
                    }
                    className="size-5"
                  />
                  Positive numbers are spending
                </label>
              </>
            ) : (
              <>
                <label className="text-fv-muted">
                  Debit (money out)
                  <select
                    className={select}
                    value={mapping.debit}
                    onChange={(e) => setColumn("debit", Number(e.target.value))}
                  >
                    {columnOptions}
                  </select>
                </label>
                <label className="text-fv-muted">
                  Credit (money in)
                  <select
                    className={select}
                    value={mapping.credit}
                    onChange={(e) =>
                      setColumn("credit", Number(e.target.value))
                    }
                  >
                    {columnOptions}
                  </select>
                </label>
              </>
            )}
          </fieldset>
        )}

        {parsed && (
          <div>
            <p className="font-semibold text-fv-ink">
              {parsed.rows.length} transactions ready
              {parsed.skipped.length > 0 &&
                `, ${parsed.skipped.length} lines skipped (no date, description or amount)`}
            </p>
            <p className="text-fv-muted">
              Money in <Money value={totals.in} /> · Money out{" "}
              <Money value={totals.out} />
            </p>
            {tooMany && (
              <p role="alert" className="mt-1 text-fv-ink">
                Import at most {MAX_ROWS} transactions at a time. Export a
                shorter date range.
              </p>
            )}
            {parsed.rows.length > 0 && (
              <div className="mt-2 max-h-56 overflow-auto rounded-xl border border-fv-hairline">
                <table className="w-full text-left text-xs">
                  <caption className="sr-only">First rows to import</caption>
                  <thead className="bg-fv-sage/40 text-fv-ink">
                    <tr>
                      <th scope="col" className="px-2 py-1.5">
                        Date
                      </th>
                      <th scope="col" className="px-2 py-1.5">
                        Description
                      </th>
                      <th scope="col" className="px-2 py-1.5 text-right">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.rows.slice(0, 8).map((row) => (
                      <tr
                        key={row.line}
                        className="border-t border-fv-hairline"
                      >
                        <td className="whitespace-nowrap px-2 py-1.5">
                          {row.date}
                        </td>
                        <td className="px-2 py-1.5">{row.name}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          <Money value={row.amount} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="text-fv-ink">
            <p className="font-semibold">{error}</p>
            {rowErrors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-fv-muted">
                {rowErrors.slice(0, 8).map((e) => (
                  <li key={`${e.row}-${e.message}`}>
                    Line {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {result && (
          <p role="status" className="font-semibold text-fv-ink">
            {result}
          </p>
        )}
      </div>
    </FvDialog>
  );
}

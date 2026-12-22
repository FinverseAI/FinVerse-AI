/**
 * Week 9: "View as table" for charts (WCAG 1.1.1 / 1.3.1). Every data
 * chart gets the same numbers as a real table, behind a native
 * <details> toggle: keyboard- and screen-reader-usable with no script,
 * collapsed by default so the visual layout is unchanged. The table
 * scrolls inside its own box, so the page never scrolls sideways at
 * 320 px.
 */
export function ChartTable({
  label,
  columns,
  rows,
  numericFrom = 1,
}: {
  /** What the chart shows, e.g. "Readiness score trend". */
  label: string;
  columns: string[];
  rows: string[][];
  /** Columns from this index on are numbers: right-aligned, tabular. */
  numericFrom?: number;
}) {
  if (rows.length === 0) return null;
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-fv-muted underline-offset-2 hover:text-fv-ink hover:underline">
        View {label.toLowerCase()} as a table
      </summary>
      <div className="mt-2 max-h-72 max-w-full overflow-auto rounded-lg border border-fv-hairline">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{label}</caption>
          <thead className="sticky top-0 bg-fv-paper">
            <tr>
              {columns.map((column, index) => (
                <th
                  key={column}
                  scope="col"
                  className={`px-3 py-2 font-medium text-fv-muted ${index >= numericFrom ? "text-right" : ""}`}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t border-fv-hairline">
                {row.map((cell, index) =>
                  index === 0 ? (
                    <th
                      key={index}
                      scope="row"
                      className="px-3 py-1.5 font-normal whitespace-nowrap"
                    >
                      {cell}
                    </th>
                  ) : (
                    <td
                      key={index}
                      className={`px-3 py-1.5 whitespace-nowrap ${index >= numericFrom ? "text-right font-mono tabular-nums" : ""}`}
                    >
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

"use client";

import { useMemo, useState } from "react";
import { formatMoney } from "../../../lib/market";
import { PROJECTION_BAND_PP, projectPortfolio } from "../../../lib/simulator";
import { PanelHeading } from "../../(module-one)/dashboard/ui";

/**
 * What-If Portfolio Simulator (item 16): a client-side projection
 * from the user's real current portfolio value. The starting value
 * comes from the portfolio summary already loaded on the page — the
 * FX-converted ₹ total when available, else the single-currency
 * total. Every render labels the output as a projection, never a
 * prediction.
 */
export function SimulatorSection({
  startingValue,
  currency = "INR",
}: {
  /** Current portfolio value to project from, or null when no single
   * comparable total exists (mixed currencies with FX unavailable). */
  startingValue: number | null;
  currency?: string;
}) {
  const [annualReturn, setAnnualReturn] = useState(10);
  const [monthlyContribution, setMonthlyContribution] = useState(0);
  const [years, setYears] = useState(10);
  const projection = useMemo(() => {
    if (startingValue === null) return null;
    try {
      return projectPortfolio({
        startingValue,
        annualReturnPercent: annualReturn,
        monthlyContribution,
        years,
      });
    } catch {
      return null;
    }
  }, [startingValue, annualReturn, monthlyContribution, years]);
  const finalYear = projection?.[projection.length - 1] ?? null;
  return (
    <article className="dash-panel">
      <PanelHeading icon="chart" title="What-if simulator" />
      <p className="mt-4 text-sm leading-6">
        Projection — based on your inputs, not a prediction. Past returns do not
        guarantee future returns.
      </p>
      {startingValue === null ? (
        <p className="mt-4 text-sm text-dash-muted">
          The simulator needs one comparable portfolio total. Your holdings span
          more than one currency and FX rates are unavailable, so no single
          starting value exists right now.
        </p>
      ) : (
        <>
          <p className="mt-4 text-sm leading-6">
            Starting from{" "}
            <strong className="font-fv-serif text-base tabular-nums">
              {formatMoney(startingValue, currency)}
            </strong>{" "}
            — your current portfolio value.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="block text-sm">
              <span className="text-dash-muted">
                Expected annual return (%)
              </span>
              <input
                type="number"
                className="dash-input mt-1 w-full"
                value={annualReturn}
                min={-90}
                max={100}
                step={0.5}
                onChange={(event) =>
                  setAnnualReturn(Number(event.target.value))
                }
              />
            </label>
            <label className="block text-sm">
              <span className="text-dash-muted">Monthly contribution (₹)</span>
              <input
                type="number"
                className="dash-input mt-1 w-full"
                value={monthlyContribution}
                min={0}
                step={500}
                onChange={(event) =>
                  setMonthlyContribution(Number(event.target.value))
                }
              />
            </label>
            <label className="block text-sm">
              <span className="text-dash-muted">Horizon (years)</span>
              <input
                type="number"
                className="dash-input mt-1 w-full"
                value={years}
                min={1}
                max={50}
                step={1}
                onChange={(event) => setYears(Number(event.target.value))}
              />
            </label>
          </div>
          {projection === null || finalYear === null ? (
            <p role="alert" className="mt-4 text-sm text-dash-red">
              Check the inputs: the return must be between −90% and 100%, the
              contribution ≥ ₹0, and the horizon 1–50 years.
            </p>
          ) : (
            <>
              <dl className="mt-4 grid gap-4 sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-dash-muted">
                    Base case ({annualReturn}% / year)
                  </dt>
                  <dd className="mt-1 font-mono text-lg">
                    {formatMoney(finalYear.base, currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-dash-muted">
                    Best case ({annualReturn + PROJECTION_BAND_PP}% / year)
                  </dt>
                  <dd className="mt-1 font-mono text-lg">
                    {formatMoney(finalYear.best, currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-dash-muted">
                    Worst case ({annualReturn - PROJECTION_BAND_PP}% / year)
                  </dt>
                  <dd className="mt-1 font-mono text-lg">
                    {formatMoney(finalYear.worst, currency)}
                  </dd>
                </div>
              </dl>
              <table className="mt-4 w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-dash-muted">
                    <th className="py-1 font-medium">Year</th>
                    <th className="py-1 font-medium">Base</th>
                    <th className="py-1 font-medium">Best</th>
                    <th className="py-1 font-medium">Worst</th>
                  </tr>
                </thead>
                <tbody>
                  {projection.slice(1).map((row) => (
                    <tr key={row.year} className="border-t border-fv-hairline">
                      <td className="py-1 tabular-nums">{row.year}</td>
                      <td className="py-1 tabular-nums">
                        {formatMoney(row.base, currency)}
                      </td>
                      <td className="py-1 tabular-nums">
                        {formatMoney(row.best, currency)}
                      </td>
                      <td className="py-1 tabular-nums">
                        {formatMoney(row.worst, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-4 text-xs leading-5 text-dash-muted">
                Monthly compounding: each month the balance grows by the annual
                return ÷ 12, then the contribution is added. The best/worst band
                is the same math at ±{PROJECTION_BAND_PP} percentage points.
                This is a projection from your inputs — not a prediction of what
                your portfolio will be worth.
              </p>
            </>
          )}
        </>
      )}
    </article>
  );
}

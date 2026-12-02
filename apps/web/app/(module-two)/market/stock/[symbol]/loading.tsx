/**
 * Stock loading state (2 Dec 2026, item: skeleton loading): the
 * spinner panel is replaced by skeleton cards shaped like the stock
 * page — headline, price, chart, and the stats grid. The stock
 * page's Suspense fallback imports this same component.
 */
export default function Loading() {
  return (
    <div
      className="grid gap-3"
      role="status"
      aria-label="Loading the stock overview"
    >
      <div className="fv-skeleton-text w-1/3" aria-hidden="true" />
      <div className="fv-skeleton h-10 w-1/2" aria-hidden="true" />
      <div className="fv-skeleton-chart" aria-hidden="true" />
      <div className="grid gap-3 md:grid-cols-4">
        <div className="fv-skeleton h-20 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-20 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-20 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-20 w-full" aria-hidden="true" />
      </div>
      <span className="sr-only">Loading the stock overview…</span>
    </div>
  );
}

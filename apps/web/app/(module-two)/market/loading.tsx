/**
 * Market loading state (2 Dec 2026, item: skeleton loading): the
 * spinner panel is replaced by skeleton cards shaped like the market
 * page — headline, overview cards, chart, and the news list.
 */
export default function Loading() {
  return (
    <div className="grid gap-3" role="status" aria-label="Loading market data">
      <div className="fv-skeleton-text w-1/4" aria-hidden="true" />
      <div className="grid gap-3 md:grid-cols-4">
        <div className="fv-skeleton h-20 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-20 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-20 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-20 w-full" aria-hidden="true" />
      </div>
      <div className="fv-skeleton-chart" aria-hidden="true" />
      <div className="grid gap-2">
        <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-9 w-full" aria-hidden="true" />
      </div>
      <span className="sr-only">Loading market data…</span>
    </div>
  );
}

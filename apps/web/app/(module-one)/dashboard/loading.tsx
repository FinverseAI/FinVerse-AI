/**
 * Dashboard loading state (2 Dec 2026, item: skeleton loading): the
 * spinner panel is replaced by skeleton cards shaped like the tracker
 * layout — hero, three metrics, the pace strip, and the balance
 * chart — in both themes (fv-skeleton uses the dash track token).
 * The loading logic is unchanged; only the fallback UI changed.
 */
export default function Loading() {
  return (
    <div
      className="grid gap-3"
      role="status"
      aria-label="Loading your dashboard"
    >
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <div className="fv-skeleton h-44 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-44 w-full" aria-hidden="true" />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="fv-skeleton h-28 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-28 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-28 w-full" aria-hidden="true" />
      </div>
      <div className="fv-skeleton h-24 w-full" aria-hidden="true" />
      <div className="fv-skeleton-chart" aria-hidden="true" />
      <span className="sr-only">Loading your dashboard…</span>
    </div>
  );
}

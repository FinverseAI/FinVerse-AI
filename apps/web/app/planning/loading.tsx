/**
 * Planning loading state (2 Dec 2026, item: skeleton loading):
 * skeleton cards shaped like the monthly plan — summary, the two
 * split panels, and the plan table — instead of a blank page while
 * the server component loads. The loading logic is unchanged.
 */
export default function Loading() {
  return (
    <div className="grid gap-3" role="status" aria-label="Loading your plan">
      <div className="fv-skeleton h-28 w-full" aria-hidden="true" />
      <div className="grid gap-3 md:grid-cols-2">
        <div className="fv-skeleton h-40 w-full" aria-hidden="true" />
        <div className="fv-skeleton h-40 w-full" aria-hidden="true" />
      </div>
      <div className="fv-skeleton h-48 w-full" aria-hidden="true" />
      <span className="sr-only">Loading your plan…</span>
    </div>
  );
}

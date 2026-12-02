/**
 * Settings loading state (2 Dec 2026, item: skeleton loading):
 * skeleton rows shaped like the settings form — heading and field
 * rows — instead of a blank page while the server component loads.
 * The loading logic is unchanged.
 */
export default function Loading() {
  return (
    <div
      className="mx-auto grid max-w-3xl gap-3"
      role="status"
      aria-label="Loading settings"
    >
      <div className="fv-skeleton-text w-1/3" aria-hidden="true" />
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="grid gap-2" aria-hidden="true">
          <div className="fv-skeleton-text w-1/4" />
          <div className="fv-skeleton h-10 w-full" />
        </div>
      ))}
      <span className="sr-only">Loading settings…</span>
    </div>
  );
}

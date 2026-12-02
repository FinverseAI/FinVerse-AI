/**
 * Goals loading state (2 Dec 2026, item: skeleton loading): skeleton
 * cards shaped like the savings-goals grid — gauge, saved amount,
 * and the milestone bar — instead of a blank page while the server
 * component loads. The loading logic is unchanged.
 */
export default function Loading() {
  return (
    <div
      className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"
      role="status"
      aria-label="Loading your goals"
    >
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="grid gap-3 rounded-[22px] border border-fv-hairline bg-fv-paper p-5"
          aria-hidden="true"
        >
          <div className="fv-skeleton-text w-1/2" />
          <div className="fv-skeleton h-24 w-24 rounded-full" />
          <div className="fv-skeleton h-4 w-2/3" />
          <div className="fv-skeleton h-1.5 w-full" />
        </div>
      ))}
      <span className="sr-only">Loading your goals…</span>
    </div>
  );
}

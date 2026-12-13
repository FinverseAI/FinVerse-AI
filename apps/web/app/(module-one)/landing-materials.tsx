/**
 * 13 Dec 2026 — real materials for the landing toys (Vivek: "inn
 * animation ko bhi as real as possible kardo"). One set of SVG paint
 * servers each toy drops into its own <defs> with an id prefix (ids
 * must be unique on the page):
 *
 *   {p}-light   top-left key light over any surface (white -> black)
 *   {p}-brush   brushed-metal grain (fine horizontal lines)
 *   {p}-chrome  polished steel, banded reflections
 *   {p}-chromev the same, vertical (hinges, cylinders)
 *   {p}-gold    struck brass for coins and the padlock body
 *   {p}-rivet   domed rivet / bolt head
 *   {p}-shade   inner shadow falling from a top edge (cavities)
 *   {p}-soft    blur for ground shadows
 *
 * Colours come from the landing's --metal-* tokens (defined on .home)
 * or are white / black at an alpha, so no new hex enters the toys.
 */

const stop = (offset: string, color: string, opacity = 1) => (
  <stop
    key={`${offset}-${color}`}
    offset={offset}
    style={{ stopColor: color, stopOpacity: opacity }}
  />
);

export function MaterialDefs({ prefix }: { prefix: string }) {
  const id = (name: string) => `${prefix}-${name}`;
  return (
    <>
      <linearGradient id={id("light")} x1="0" y1="0" x2="1" y2="1">
        {stop("0%", "white", 0.22)}
        {stop("45%", "white", 0.02)}
        {stop("100%", "black", 0.32)}
      </linearGradient>
      <pattern
        id={id("brush")}
        width="6"
        height="3"
        patternUnits="userSpaceOnUse"
      >
        <rect width="6" height="1" fill="white" opacity="0.05" />
      </pattern>
      <linearGradient id={id("chrome")} x1="0" y1="0" x2="0" y2="1">
        {stop("0%", "var(--metal-silver-hi)")}
        {stop("38%", "var(--metal-silver)")}
        {stop("52%", "var(--metal-silver-lo)")}
        {stop("70%", "var(--metal-silver-hi)")}
        {stop("100%", "var(--metal-silver-edge)")}
      </linearGradient>
      <linearGradient id={id("chromev")} x1="0" y1="0" x2="1" y2="0">
        {stop("0%", "var(--metal-silver-edge)")}
        {stop("35%", "var(--metal-silver-hi)")}
        {stop("60%", "var(--metal-silver)")}
        {stop("100%", "var(--metal-silver-ink)")}
      </linearGradient>
      <radialGradient id={id("gold")} cx="35%" cy="30%" r="80%">
        {stop("0%", "var(--metal-gold-hi)")}
        {stop("45%", "var(--metal-gold)")}
        {stop("85%", "var(--metal-gold-lo)")}
        {stop("100%", "var(--metal-gold-edge)")}
      </radialGradient>
      <radialGradient id={id("rivet")} cx="35%" cy="30%" r="75%">
        {stop("0%", "var(--metal-silver-hi)")}
        {stop("55%", "var(--metal-silver-lo)")}
        {stop("100%", "var(--metal-silver-ink)")}
      </radialGradient>
      <linearGradient id={id("shade")} x1="0" y1="0" x2="0" y2="1">
        {stop("0%", "black", 0.55)}
        {stop("35%", "black", 0.12)}
        {stop("100%", "black", 0)}
      </linearGradient>
      <filter id={id("soft")} x="-20%" y="-200%" width="140%" height="500%">
        <feGaussianBlur stdDeviation="6" />
      </filter>
    </>
  );
}

/** Ground contact shadow under a toy. */
export function GroundShadow({
  prefix,
  cx,
  cy,
  rx,
}: {
  prefix: string;
  cx: number;
  cy: number;
  rx: number;
}) {
  return (
    <ellipse
      cx={cx}
      cy={cy}
      rx={rx}
      ry={rx * 0.08}
      fill="black"
      opacity="0.35"
      filter={`url(#${prefix}-soft)`}
    />
  );
}

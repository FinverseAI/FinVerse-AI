"use client";

import {
  MOOD_LABEL_COPY,
  type MarketMoodResponse,
} from "../../../lib/market-mood";

/** Semicircular dial geometry: centre (180, 180), band radius 140.
   Sized so the dial is the hero of the section, like the reference
   fear-and-greed gauge: a light track, thin coloured zone arcs, and
   the zone words written along the arc itself. */
const DIAL_CX = 180;
const DIAL_CY = 180;
const DIAL_RADIUS = 140;
const DIAL_BAND_WIDTH = 12;

/** Zone arcs, in score order: [from, to, colour, name]. Four zones
   only (9 Dec 2026): the old neutral middle band is split at 50, so
   Fear runs 25–50 and Greed 50–75. This is display only — the
   underlying score formula and weights are unchanged. Colours are
   the fear-and-greed spectrum (green → amber → red) so the dial
   reads the same on both themes; the score number is always printed
   too, so colour is never the only signal. */
const ZONES: ReadonlyArray<{
  from: number;
  to: number;
  colour: string;
  name: string;
}> = [
  { from: 0, to: 25, colour: "#16a34a", name: "Extreme Fear" },
  { from: 25, to: 50, colour: "#f59e0b", name: "Fear" },
  { from: 50, to: 75, colour: "#f97316", name: "Greed" },
  { from: 75, to: 100, colour: "#dc2626", name: "Extreme Greed" },
];

/**
 * The display label for a score on the four-zone dial: under 25
 * Extreme Fear, under 50 Fear, under 75 Greed, 75 and over Extreme
 * Greed. Derived from the score itself (not the response label, whose
 * five-band vocabulary still includes Neutral) so the word under the
 * dial always matches the zone the needle sits in.
 */
export function moodDisplayLabel(score: number): {
  label: string;
  blurb: string;
} {
  if (score < 25) return MOOD_LABEL_COPY["extreme-fear"];
  if (score < 50) return MOOD_LABEL_COPY.fear;
  if (score < 75) return MOOD_LABEL_COPY.greed;
  return MOOD_LABEL_COPY["extreme-greed"];
}

function polar(score: number, radius: number): { x: number; y: number } {
  // Score 0 sits at 180° (left), 100 at 0° (right), over the top.
  const angle = ((180 - score * 1.8) * Math.PI) / 180;
  return {
    x: DIAL_CX + radius * Math.cos(angle),
    y: DIAL_CY - radius * Math.sin(angle),
  };
}

function arcPath(from: number, to: number, radius: number): string {
  const start = polar(from, radius);
  const end = polar(to, radius);
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/** A zone's word written along the arc at the zone's midpoint,
   rotated to follow the curve (like the reference gauge: EXTREME
   FEAR down the left, FEAR / GREED across the top, EXTREME GREED
   down the right). The text itself stays Title Case so tests and
   screen readers read the zone name; CSS uppercases it visually. */
function zoneWord(zone: {
  from: number;
  to: number;
  name: string;
  colour: string;
}) {
  const mid = (zone.from + zone.to) / 2;
  const angle = 180 - mid * 1.8;
  const point = polar(mid, DIAL_RADIUS + 24);
  return (
    <text
      key={zone.name}
      x={point.x}
      y={point.y + 4}
      textAnchor="middle"
      fontSize={11}
      fill={zone.colour}
      letterSpacing={1}
      style={{ textTransform: "uppercase" }}
      transform={`rotate(${90 - angle} ${point.x} ${point.y})`}
    >
      {zone.name}
    </text>
  );
}

/**
 * Market Mood Index gauge: FinVerse's own deterministic 0–100
 * fear-and-greed read, drawn as a semicircular dial with the four
 * zones and the big score. Pure presentational half: the parent
 * fetches /api/market/mood and passes the response through, so
 * render tests can drive it with fixture data. When the data cannot
 * be loaded the section says so instead of guessing a mood.
 */
export function MoodGauge({
  mood,
  loading,
  error,
  onRefresh,
}: {
  mood?: MarketMoodResponse | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
}) {
  // The needle renders at the score's angle; the CSS transition
  // animates it whenever the score changes on refresh.
  const score = mood?.score ?? 0;
  const needleDegrees = score * 1.8;
  const copy = moodDisplayLabel(score);
  // The zone the score sits in colours the big number, like the
  // reference gauge (red when Extreme Greed, green when Extreme Fear).
  const scoreColour =
    ZONES.find(
      (zone) => score >= zone.from && (score < zone.to || zone.to === 100),
    )?.colour ?? "#9ca3af";
  return (
    <section className="dash-panel mood-gauge" aria-label="Market Mood Index">
      <div className="desk-heading">
        <div>
          <h2 className="finance-panel-title">Market Mood Index</h2>
        </div>
        <button
          type="button"
          className="grid size-8 shrink-0 cursor-pointer place-items-center border-0 bg-transparent p-0 text-fv-muted transition-colors hover:text-fv-ink disabled:cursor-default disabled:opacity-60"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh"
          title="Refresh"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={loading ? "animate-spin" : undefined}
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
          </svg>
        </button>
      </div>
      {loading && !mood ? (
        <p role="status" className="desk-muted">
          Loading market mood…
        </p>
      ) : error || !mood || !mood.available || mood.score === null ? (
        <p role="status" className="desk-muted">
          Market mood unavailable — market data could not be loaded.
          {mood?.reason ? ` ${mood.reason}` : ""}
          {error ? ` ${error}` : ""}{" "}
          <button type="button" className="desk-link" onClick={onRefresh}>
            Retry
          </button>
        </p>
      ) : (
        <div className="mood-gauge-body">
          <div className="mood-dial-wrap">
            <svg
              viewBox="0 0 360 210"
              role="img"
              aria-label={`Market Mood Index ${mood.score.toFixed(1)}, ${copy.label}`}
              className="mood-dial"
            >
              <path
                d={arcPath(0, 100, DIAL_RADIUS)}
                fill="none"
                stroke="var(--color-dash-border)"
                strokeWidth={DIAL_BAND_WIDTH}
              />
              {ZONES.map((zone) => (
                <path
                  key={zone.name}
                  d={arcPath(zone.from, zone.to, DIAL_RADIUS)}
                  fill="none"
                  stroke={zone.colour}
                  strokeWidth={DIAL_BAND_WIDTH}
                  strokeLinecap="butt"
                />
              ))}
              {ZONES.map((zone) => zoneWord(zone))}
              <g
                style={{
                  transform: `rotate(${needleDegrees}deg)`,
                  transformOrigin: `${DIAL_CX}px ${DIAL_CY}px`,
                  transition: "transform 0.8s ease",
                }}
              >
                <line
                  x1={DIAL_CX}
                  y1={DIAL_CY}
                  x2={DIAL_CX - 105}
                  y2={DIAL_CY}
                  stroke="#dc2626"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </g>
              <circle cx={DIAL_CX} cy={DIAL_CY} r="7" fill="#dc2626" />
              <circle
                cx={DIAL_CX}
                cy={DIAL_CY}
                r="2.5"
                fill="var(--color-fv-paper)"
              />
            </svg>
            <p className="mood-value">
              <strong style={{ color: scoreColour }}>
                {mood.score.toFixed(1)}
              </strong>
              <span>{copy.label}</span>
            </p>
            <p className="desk-muted mood-blurb">{copy.blurb}</p>
          </div>
        </div>
      )}
    </section>
  );
}

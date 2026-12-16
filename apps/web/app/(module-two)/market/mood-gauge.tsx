"use client";

import { useEffect, useRef, type CSSProperties } from "react";

import {
  MOOD_LABEL_COPY,
  type MarketMoodResponse,
} from "../../../lib/market-mood";

/** Semicircular dial geometry: centre (180, 180), band radius 140.
   Sized so the dial is the hero of the section, like the reference
   fear-and-greed gauge: a light track, thin coloured zone arcs, and
   the zone words written along the arc itself. */
const DIAL_CX = 200;
const DIAL_CY = 206;
const DIAL_RADIUS = 146;
const DIAL_BAND_WIDTH = 14;
/** 14 Dec 2026 — realistic instrument: a metal bezel around a dark
   recessed face, the zone band, fine ticks every 2 points (major
   every 10), numerals, a tapered needle with a cast shadow, a domed
   hub and a glass glare. Radii below are all from the same centre. */
const BEZEL_RADIUS = 174;
const FACE_RADIUS = 163;
const FACE_FOOT = 22;
const TICK_OUTER = 135;
const NEEDLE_LENGTH = 132;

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
  const point = polar(mid, BEZEL_RADIUS + 15);
  return (
    <text
      key={zone.name}
      x={point.x}
      y={point.y + 4}
      textAnchor="middle"
      fontSize={12}
      fontWeight={700}
      fill={zone.colour}
      letterSpacing={1.2}
      style={{ textTransform: "uppercase" }}
      transform={`rotate(${90 - angle} ${point.x} ${point.y})`}
    >
      {zone.name}
    </text>
  );
}

/** The face shape: the upper half-disc plus a short foot under the
   hub, so the hub cap sits on the face like a real panel meter. */
function facePath(radius: number, foot: number): string {
  const left = DIAL_CX - radius;
  const right = DIAL_CX + radius;
  return `M ${left} ${DIAL_CY} A ${radius} ${radius} 0 0 1 ${right} ${DIAL_CY} L ${right} ${DIAL_CY + foot} L ${left} ${DIAL_CY + foot} Z`;
}

/** Tick marks every 2 points, longer every 10 — computed once at
   module load, so server and client draw the same marks. */
const TICKS = Array.from({ length: 51 }, (_, index) => {
  const value = index * 2;
  const major = value % 10 === 0;
  const outer = polar(value, TICK_OUTER);
  const inner = polar(value, TICK_OUTER - (major ? 13 : 6));
  return { value, major, outer, inner };
});

const NUMERALS = [0, 25, 50, 75, 100].map((value) => ({
  value,
  point: polar(value, TICK_OUTER - 27),
}));

/** The needle, drawn pointing at score 0 (left) and rotated by the
   score: a long tapered blade, a short counterweight tail. */
const NEEDLE_POINTS = [
  [DIAL_CX - NEEDLE_LENGTH, DIAL_CY],
  [DIAL_CX - 6, DIAL_CY - 5.5],
  [DIAL_CX + 30, DIAL_CY - 3.5],
  [DIAL_CX + 30, DIAL_CY + 3.5],
  [DIAL_CX - 6, DIAL_CY + 5.5],
]
  .map(([x, y]) => `${x},${y}`)
  .join(" ");

/** Counts the printed score up from where it was (0 on first show)
   to the new value, writing the text node directly so React never
   re-renders per frame. The server HTML already holds the real
   score; reduced motion keeps it as is. */
function useCountUp(score: number) {
  const ref = useRef<HTMLElement | null>(null);
  const shown = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const from = shown.current;
    shown.current = score;
    if (reduce || from === score) {
      el.textContent = score.toFixed(1);
      return;
    }
    const start = performance.now();
    const duration = 1400;
    let frame = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = (from + (score - from) * eased).toFixed(1);
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.textContent = score.toFixed(1);
    };
  }, [score]);
  return ref;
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
  const activeZone = ZONES.find(
    (zone) => score >= zone.from && (score < zone.to || zone.to === 100),
  );
  const scoreRef = useCountUp(score);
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
              viewBox="0 0 400 252"
              role="img"
              aria-label={`Market Mood Index ${mood.score.toFixed(1)}, ${copy.label}`}
              className="mood-dial"
              style={{ "--needle": `${needleDegrees}deg` } as CSSProperties}
            >
              <defs>
                <linearGradient id="fv-mood-bezel" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="rgb(236 240 236)" />
                  <stop offset="0.45" stopColor="rgb(150 160 156)" />
                  <stop offset="0.55" stopColor="rgb(214 220 216)" />
                  <stop offset="1" stopColor="rgb(92 102 98)" />
                </linearGradient>
                <radialGradient id="fv-mood-face" cx="0.5" cy="0.95" r="0.9">
                  <stop offset="0" stopColor="rgb(30 64 56)" />
                  <stop offset="0.7" stopColor="rgb(18 45 40)" />
                  <stop offset="1" stopColor="rgb(8 24 21)" />
                </radialGradient>
                <linearGradient
                  id="fv-mood-glass"
                  x1="0"
                  y1="0"
                  x2="0.7"
                  y2="1"
                >
                  <stop
                    offset="0"
                    stopColor="rgb(255 255 255)"
                    stopOpacity="0.22"
                  />
                  <stop
                    offset="0.45"
                    stopColor="rgb(255 255 255)"
                    stopOpacity="0.04"
                  />
                  <stop
                    offset="1"
                    stopColor="rgb(255 255 255)"
                    stopOpacity="0"
                  />
                </linearGradient>
                <linearGradient id="fv-mood-needle" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="rgb(255 120 110)" />
                  <stop offset="0.5" stopColor="rgb(220 38 38)" />
                  <stop offset="1" stopColor="rgb(140 18 18)" />
                </linearGradient>
                <radialGradient id="fv-mood-hub" cx="0.35" cy="0.3" r="0.8">
                  <stop offset="0" stopColor="rgb(250 252 250)" />
                  <stop offset="0.45" stopColor="rgb(176 186 182)" />
                  <stop offset="1" stopColor="rgb(70 80 76)" />
                </radialGradient>
                <filter
                  id="fv-mood-blur"
                  x="-20%"
                  y="-60%"
                  width="140%"
                  height="220%"
                >
                  <feGaussianBlur stdDeviation="2.6" />
                </filter>
                <filter
                  id="fv-mood-glow"
                  x="-30%"
                  y="-30%"
                  width="160%"
                  height="160%"
                >
                  <feGaussianBlur stdDeviation="5" />
                </filter>
              </defs>
              {/* Bezel, then the recessed face inside it. */}
              <path
                d={facePath(BEZEL_RADIUS, FACE_FOOT + 11)}
                fill="url(#fv-mood-bezel)"
                className="mood-bezel"
              />
              <path
                d={facePath(FACE_RADIUS, FACE_FOOT)}
                fill="url(#fv-mood-face)"
              />
              <path
                d={arcPath(0, 100, DIAL_RADIUS)}
                fill="none"
                stroke="rgb(255 255 255 / 0.08)"
                strokeWidth={DIAL_BAND_WIDTH}
              />
              {activeZone ? (
                <path
                  d={arcPath(activeZone.from, activeZone.to, DIAL_RADIUS)}
                  fill="none"
                  stroke={activeZone.colour}
                  strokeWidth={DIAL_BAND_WIDTH + 6}
                  filter="url(#fv-mood-glow)"
                  className="mood-zone-glow"
                />
              ) : null}
              {ZONES.map((zone) => (
                <path
                  key={zone.name}
                  d={arcPath(zone.from, zone.to, DIAL_RADIUS)}
                  fill="none"
                  stroke={zone.colour}
                  strokeWidth={DIAL_BAND_WIDTH}
                  strokeLinecap="butt"
                  className={
                    zone === activeZone ? "mood-zone is-active" : "mood-zone"
                  }
                />
              ))}
              {TICKS.map((tick) => (
                <line
                  key={tick.value}
                  x1={tick.outer.x}
                  y1={tick.outer.y}
                  x2={tick.inner.x}
                  y2={tick.inner.y}
                  stroke="rgb(247 245 236)"
                  strokeOpacity={tick.major ? 0.85 : 0.4}
                  strokeWidth={tick.major ? 2 : 1}
                  strokeLinecap="round"
                />
              ))}
              {NUMERALS.map((numeral) => (
                <text
                  key={numeral.value}
                  x={numeral.point.x}
                  y={numeral.point.y + 4}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={600}
                  fill="rgb(247 245 236 / 0.75)"
                  className="mood-numeral"
                >
                  {numeral.value}
                </text>
              ))}
              {ZONES.map((zone) => zoneWord(zone))}
              {/* The needle's shadow falls down-right in screen space,
                 so it is offset outside the rotation. */}
              <g transform="translate(3 6)" opacity="0.45">
                <g className="mood-needle">
                  <g className="mood-needle-live">
                    <polygon
                      points={NEEDLE_POINTS}
                      fill="rgb(0 0 0)"
                      filter="url(#fv-mood-blur)"
                    />
                  </g>
                </g>
              </g>
              <g className="mood-needle">
                <g className="mood-needle-live">
                  <polygon points={NEEDLE_POINTS} fill="url(#fv-mood-needle)" />
                  <line
                    x1={DIAL_CX - NEEDLE_LENGTH + 6}
                    y1={DIAL_CY - 0.6}
                    x2={DIAL_CX - 6}
                    y2={DIAL_CY - 2.6}
                    stroke="rgb(255 210 205)"
                    strokeOpacity="0.7"
                    strokeWidth="1"
                  />
                </g>
              </g>
              <circle
                cx={DIAL_CX}
                cy={DIAL_CY + 2}
                r="15"
                fill="rgb(0 0 0 / 0.35)"
                filter="url(#fv-mood-blur)"
              />
              <circle
                cx={DIAL_CX}
                cy={DIAL_CY}
                r="14"
                fill="url(#fv-mood-hub)"
              />
              <circle cx={DIAL_CX} cy={DIAL_CY} r="5" fill="rgb(220 38 38)" />
              <circle
                cx={DIAL_CX - 1.5}
                cy={DIAL_CY - 1.5}
                r="1.6"
                fill="rgb(255 255 255 / 0.8)"
              />
              {/* Glass over the whole face. */}
              <path
                d={facePath(FACE_RADIUS, FACE_FOOT)}
                fill="url(#fv-mood-glass)"
                pointerEvents="none"
              />
            </svg>
            <p className="mood-value">
              <strong
                ref={scoreRef}
                // Ink, not the zone colour: orange on the sage card was
                // 1.79:1 (axe). Needle, zone glow and label carry colour.
                className="mood-score"
              >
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

"use client";

import { useState } from "react";
import { freshnessLabel } from "../../../lib/market";
import { formatNewsDate } from "../../../lib/rag";
import {
  MOOD_LABEL_COPY,
  type MarketMoodResponse,
  type MoodComponent,
} from "../../../lib/market-mood";

/** Semicircular dial geometry: centre (180, 180), band radius 140.
   Sized so the dial is the hero of the section, like the reference
   fear-and-greed gauge: a light track, thin coloured zone arcs, and
   the zone words written along the arc itself. */
const DIAL_CX = 180;
const DIAL_CY = 180;
const DIAL_RADIUS = 140;
const DIAL_BAND_WIDTH = 12;

/** Zone arcs, in score order: [from, to, colour, name]. Colours are
   the fear-and-greed spectrum (green → amber → red) so the dial reads
   the same on both themes; the score number is always printed too,
   so colour is never the only signal. */
const ZONES: ReadonlyArray<{
  from: number;
  to: number;
  colour: string;
  name: string;
  /** Whether the zone's word is written along the arc. The Neutral
      band is narrow and stays unlabelled on the dial; it is listed
      in the "How it's calculated" method instead. */
  labelOnArc: boolean;
}> = [
  {
    from: 0,
    to: 25,
    colour: "#16a34a",
    name: "Extreme Fear",
    labelOnArc: true,
  },
  { from: 25, to: 45, colour: "#f59e0b", name: "Fear", labelOnArc: true },
  { from: 45, to: 55, colour: "#9ca3af", name: "Neutral", labelOnArc: false },
  { from: 55, to: 75, colour: "#f97316", name: "Greed", labelOnArc: true },
  {
    from: 75,
    to: 100,
    colour: "#dc2626",
    name: "Extreme Greed",
    labelOnArc: true,
  },
];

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

const COMPONENT_COPY: ReadonlyArray<{
  key: "momentum" | "breadth" | "volatility" | "extremes";
  name: string;
}> = [
  { key: "momentum", name: "Momentum" },
  { key: "breadth", name: "Breadth" },
  { key: "volatility", name: "Volatility" },
  { key: "extremes", name: "52-week extremes" },
];

function ComponentRow({
  component,
  name,
}: {
  component: MoodComponent;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="mood-component">
      <button
        type="button"
        className="mood-component-head"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>
          <strong>{name}</strong>
          <small>
            Weight {Math.round(component.weight * 100)}%
            {!component.available && " · No data — scored neutral 50"}
          </small>
        </span>
        <span className="mood-component-score">
          {component.available ? component.score.toFixed(1) : "–"}
        </span>
      </button>
      <div
        className="mood-bar"
        role="img"
        aria-label={`${name}: ${component.available ? `score ${component.score.toFixed(1)}` : "no data, scored neutral 50"}`}
      >
        <i
          style={{
            width: `${component.score}%`,
            background: component.available
              ? "var(--color-dash-green)"
              : "var(--color-fv-muted)",
          }}
        />
      </div>
      {open && (
        <p className="desk-muted">
          {component.value} — {component.detail}
          {component.reason ? ` ${component.reason}` : ""}
        </p>
      )}
    </li>
  );
}

/**
 * Market Mood Index gauge: FinVerse's own deterministic 0–100
 * fear-and-greed read, drawn as a semicircular dial with the five
 * zones, the big score, and the per-component breakdown. Pure
 * presentational half: the parent fetches /api/market/mood and
 * passes the response through, so render tests can drive it with
 * fixture data. When the data cannot be loaded the section says so
 * instead of guessing a mood.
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
  const copy = mood?.label ? MOOD_LABEL_COPY[mood.label] : null;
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
          <p className="desk-muted">
            FinVerse fear-and-greed read · NIFTY 50, live Yahoo Finance data
          </p>
        </div>
        <button
          type="button"
          className="dash-small-button"
          onClick={onRefresh}
          disabled={loading}
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {loading && !mood ? (
        <p role="status" className="desk-muted">
          Loading market mood…
        </p>
      ) : error || !mood || !mood.available || mood.score === null || !copy ? (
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
              {ZONES.filter((zone) => zone.labelOnArc).map((zone) =>
                zoneWord(zone),
              )}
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
            <p className="desk-muted">
              Updated {freshnessLabel(mood.fetchedAt)}
              {mood.asOf
                ? ` · NIFTY 50 bars to ${formatNewsDate(mood.asOf)}`
                : ""}
              {mood.stale
                ? " · Showing the last known reading — the latest data could not be loaded."
                : ""}
              {mood.demo
                ? " Guest demo — computed from the seeded demo data, not live market data. Sign in for the live Yahoo Finance read."
                : ""}
              {" Source: "}
              {mood.source}.
            </p>
          </div>
          <ul className="mood-components">
            {COMPONENT_COPY.map(({ key, name }) => (
              <ComponentRow
                key={key}
                component={mood.components[key]}
                name={name}
              />
            ))}
          </ul>
          <div>
            <details className="mood-method">
              <summary>How it&apos;s calculated</summary>
              <p className="desk-muted">{mood.method}</p>
              <ul className="desk-muted">
                <li>Under 25 — Extreme Fear</li>
                <li>Under 45 — Fear</li>
                <li>Under 55 — Neutral</li>
                <li>Under 75 — Greed</li>
                <li>75 and over — Extreme Greed</li>
              </ul>
              <p className="desk-muted">
                FinVerse&apos;s own index from live market data — not
                Tickertape&apos;s Market Mood Index, whose number is their
                proprietary calculation.
              </p>
            </details>
          </div>
        </div>
      )}
    </section>
  );
}

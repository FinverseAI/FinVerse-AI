"use client";

import { useState } from "react";
import { freshnessLabel } from "../../../lib/market";
import { formatNewsDate } from "../../../lib/rag";
import {
  MOOD_LABEL_COPY,
  type MarketMoodResponse,
  type MoodComponent,
} from "../../../lib/market-mood";

/** Semicircular dial geometry: centre (110, 116), band radius 88. */
const DIAL_CX = 110;
const DIAL_CY = 116;
const DIAL_RADIUS = 88;
const DIAL_BAND_WIDTH = 15;

/** Zone arcs, in score order: [from, to, colour token]. */
const ZONES: ReadonlyArray<{
  from: number;
  to: number;
  colour: string;
  name: string;
}> = [
  { from: 0, to: 25, colour: "var(--color-dash-green)", name: "Extreme Fear" },
  { from: 25, to: 45, colour: "var(--color-fv-sage)", name: "Fear" },
  { from: 45, to: 55, colour: "var(--color-fv-muted)", name: "Neutral" },
  { from: 55, to: 75, colour: "var(--color-fv-volt)", name: "Greed" },
  { from: 75, to: 100, colour: "var(--color-dash-red)", name: "Extreme Greed" },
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
              viewBox="0 0 220 128"
              role="img"
              aria-label={`Market Mood Index ${mood.score.toFixed(1)}, ${copy.label}`}
              className="mood-dial"
            >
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
              {[0, 25, 45, 55, 75, 100].map((tick) => {
                const outer = polar(tick, DIAL_RADIUS + 8);
                const inner = polar(tick, DIAL_RADIUS - 8);
                const label = polar(tick, DIAL_RADIUS - 24);
                return (
                  <g key={tick}>
                    <line
                      x1={inner.x}
                      y1={inner.y}
                      x2={outer.x}
                      y2={outer.y}
                      stroke="var(--color-fv-ink)"
                      strokeWidth="1"
                    />
                    <text
                      x={label.x}
                      y={label.y + 4}
                      textAnchor="middle"
                      fontSize={11}
                      fill="var(--color-fv-muted)"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}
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
                  x2={DIAL_CX - 56}
                  y2={DIAL_CY}
                  stroke="var(--color-dash-red)"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </g>
              <circle
                cx={DIAL_CX}
                cy={DIAL_CY}
                r="6"
                fill="var(--color-dash-red)"
              />
              <circle
                cx={DIAL_CX}
                cy={DIAL_CY}
                r="2"
                fill="var(--color-fv-paper)"
              />
            </svg>
            <p className="mood-value">
              <strong>{mood.score.toFixed(1)}</strong>
              <span>{copy.label}</span>
            </p>
            <p className="desk-muted mood-blurb">{copy.blurb}</p>
            <ul className="mood-legend" aria-label="Mood zones">
              {ZONES.map((zone) => (
                <li key={zone.name}>
                  <i style={{ background: zone.colour }} />
                  {zone.name}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <ul className="mood-components">
              {COMPONENT_COPY.map(({ key, name }) => (
                <ComponentRow
                  key={key}
                  component={mood.components[key]}
                  name={name}
                />
              ))}
            </ul>
            <p className="desk-muted mt-2">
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

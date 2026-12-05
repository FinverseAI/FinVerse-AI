"use client";

import { useEffect, useState } from "react";
import type { PortfolioHealth } from "../../../lib/market";
import { PanelHeading, ProgressBar } from "../../(module-one)/dashboard/ui";
import {
  activityError,
  activityRequest,
} from "../../(module-one)/dashboard/use-activity";

/** Band label for a health score — the same thresholds as the backend
 * scorer (portfolio.health.ts): 70+ Healthy, 40+ Fair, below Needs
 * attention. */
export function healthBandLabel(score: number): string {
  if (score >= 70) return "Healthy";
  if (score >= 40) return "Fair";
  return "Needs attention";
}

/**
 * The health score card (item 15), rendered from data: the score, the
 * per-component breakdown with one-line explanations, and the formula
 * note. Kept separate from the fetch so tests can render it from a
 * fixture — renderToString never runs the fetch effect.
 */
export function HealthScoreCard({ health }: { health: PortfolioHealth }) {
  if (health.score === null) {
    return (
      <article className="dash-panel">
        <PanelHeading icon="chart" title="Portfolio health score" />
        <p className="mt-4 text-sm text-dash-muted">
          {health.message ?? "Add a holding to see your health score."}
        </p>
      </article>
    );
  }
  return (
    <article className="dash-panel">
      <PanelHeading icon="chart" title="Portfolio health score" />
      <p className="mt-4 flex items-baseline gap-2">
        <span className="font-fv-serif text-3xl leading-9 tabular-nums">
          {health.score.toFixed(1)}
        </span>
        <span className="text-sm text-dash-muted">
          / 100 · {healthBandLabel(health.score)}
        </span>
      </p>
      <ul className="mt-4 space-y-4">
        {health.components.map((component) => (
          <li key={component.key}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium">
                {component.label}
                {component.neutral ? " (neutral)" : ""}
              </span>
              <span className="font-mono text-xs text-dash-muted">
                {component.score.toFixed(1)} / {component.max}
              </span>
            </div>
            <div className="mt-2">
              <ProgressBar
                value={(component.score / component.max) * 100}
                label={`${component.label} score`}
                tone="accent"
              />
            </div>
            <p className="mt-1 text-xs leading-5 text-dash-muted">
              {component.explanation}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs leading-5 text-dash-muted">
        Deterministic score from your holdings — diversification 30,
        concentration 25, volatility 25, goal alignment 20. No AI judgement: the
        same holdings always give the same score.
        {health.goalsCount === 0
          ? " You have no goals set, so goal alignment is scored neutrally."
          : ""}
      </p>
    </article>
  );
}

/**
 * The health section on the portfolio page: fetches the score from
 * GET /api/market/portfolio/health. Guests never fetch — the demo
 * portfolio carries no health score, and the section says so.
 */
export function HealthScoreSection({ isGuest = false }: { isGuest?: boolean }) {
  const [health, setHealth] = useState<PortfolioHealth | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (isGuest) return;
    let active = true;
    activityRequest<PortfolioHealth>("/api/market/portfolio/health")
      .then((data) => {
        if (active) setHealth(data);
      })
      .catch((caught: unknown) => {
        if (active) setError(activityError(caught));
      });
    return () => {
      active = false;
    };
  }, [isGuest]);
  if (isGuest) {
    return (
      <HealthScoreCard
        health={{
          score: null,
          components: [],
          holdingsCount: 0,
          pricedHoldings: 0,
          goalsCount: 0,
          asOf: null,
          message:
            "Sign in to see your portfolio health score — the demo portfolio does not include one.",
        }}
      />
    );
  }
  if (error) {
    return (
      <article className="dash-panel">
        <PanelHeading icon="chart" title="Portfolio health score" />
        <p role="alert" className="mt-4 text-sm text-dash-red">
          {error}
        </p>
      </article>
    );
  }
  if (!health) {
    return (
      <article className="dash-panel">
        <PanelHeading icon="chart" title="Portfolio health score" />
        <p role="status" className="mt-4 text-sm text-dash-muted">
          Loading health score…
        </p>
      </article>
    );
  }
  return <HealthScoreCard health={health} />;
}

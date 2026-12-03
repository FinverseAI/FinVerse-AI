"use client";

/**
 * Shared page states (revamp items 89–91, 94, 98): skeletons shaped like
 * the content, empty states as invitations, error states with cause +
 * recovery, and the Linear-style page header (item 20).
 */
import type { ReactNode } from "react";
import { Icon } from "../app/(module-one)/dashboard/ui";

export function PageHeader({
  title,
  subtitle,
  actionLabel,
  actionHref,
  onAction,
  freshness,
}: {
  title: string;
  subtitle: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  freshness?: string;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {/* Page title: same role/size as the AppShell page titles
            (font-fv-serif text-fv-title, 40–56px) — the old
            fv-page-title (28–32px) made Settings the only page whose
            title sat a full step below every other page. */}
        <h1 className="font-fv-serif text-fv-title">{title}</h1>
        <p className="mt-1 text-sm leading-6 text-dash-muted">{subtitle}</p>
        {freshness && <p className="fv-freshness mt-1">{freshness}</p>}
      </div>
      {actionLabel &&
        (actionHref ? (
          <a href={actionHref} className="dash-primary shrink-0">
            {actionLabel}
          </a>
        ) : (
          <button
            type="button"
            onClick={onAction}
            className="dash-primary shrink-0"
          >
            {actionLabel}
          </button>
        ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading table" className="grid gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="fv-skeleton h-9 w-full" aria-hidden="true" />
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export function ChartSkeleton() {
  return (
    <div role="status" aria-label="Loading chart">
      <div className="fv-skeleton-chart" aria-hidden="true" />
      <span className="sr-only">Loading chart…</span>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="dash-panel grid gap-3 p-4"
    >
      <div className="fv-skeleton-text w-1/3" aria-hidden="true" />
      <div className="fv-skeleton h-8 w-2/3" aria-hidden="true" />
      <div className="fv-skeleton-text w-1/2" aria-hidden="true" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  actionLabel,
  actionHref,
  onAction,
}: {
  title: string;
  body: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
}) {
  return (
    <div className="dash-panel grid place-items-center gap-2 px-4 py-10 text-center">
      <Icon name="target" className="size-6 text-dash-accent" />
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-sm leading-6 text-dash-muted">{body}</p>
      {actionLabel &&
        (actionHref ? (
          <a href={actionHref} className="dash-primary mt-1">
            {actionLabel}
          </a>
        ) : (
          <button
            type="button"
            onClick={onAction}
            className="dash-primary mt-1"
          >
            {actionLabel}
          </button>
        ))}
    </div>
  );
}

export function ErrorState({
  title,
  cause,
  onRetry,
  retryLabel = "Retry",
}: {
  title: string;
  cause: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div role="alert" className="dash-panel grid gap-2 px-4 py-6">
      <p className="text-sm font-medium">{title}</p>
      <p className="text-sm leading-6 text-dash-muted">{cause}</p>
      {onRetry && (
        <div>
          <button
            type="button"
            onClick={onRetry}
            className="dash-small-button mt-1"
          >
            {retryLabel}
          </button>
        </div>
      )}
    </div>
  );
}

export function SectionTitle({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="fv-section-title">{title}</h2>
      {children}
    </div>
  );
}

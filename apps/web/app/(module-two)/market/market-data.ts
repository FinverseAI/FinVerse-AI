"use client";

import { useEffect, useState } from "react";
import { useSyncedRefresh, type SyncKey } from "../../../lib/activity-sync";
import { fetchJsonWithRetry } from "../../../lib/market-fetch";
import { activityError } from "../../(module-one)/dashboard/use-activity";

/**
 * Shared market data hook: fetch once, refetch on invalidation for
 * these keys, every 30s while the tab is visible, and once when a
 * hidden tab becomes visible again. (Realtime sync — no SSE on Netlify
 * functions.)
 *
 * Each load retries with backoff (L1): a cold backend's first attempt
 * can fail while it warms up, and the page must keep its honest
 * loading state through the retries instead of flashing an error.
 * `loading` stays true until data arrives or the retries are
 * exhausted, so the "unavailable" state only appears after the last
 * attempt fails.
 */
export function useMarketData<T>(
  path: string,
  enabled: boolean,
  keys: SyncKey[],
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useSyncedRefresh(keys, () => setRevision((r) => r + 1));
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function load() {
      try {
        const body = await fetchJsonWithRetry<T>(path, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setData(body);
          setError("");
        }
      } catch (caught) {
        if (!controller.signal.aborted) {
          setData(null);
          setError(activityError(caught));
        }
      }
    }
    void load();
    return () => {
      controller.abort();
    };
  }, [path, enabled, revision]);
  return {
    data,
    error,
    loading: !data && !error,
    refresh: () => setRevision((r) => r + 1),
  };
}

"use client";

import { useEffect, useRef, useState } from "react";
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
 *
 * A failed *refresh* keeps the last good data on screen: clearing it
 * would blank a working table because one 30s poll failed. The
 * failure is reported as `refreshError` (and `stale`) instead, so a
 * page can say "couldn't refresh" next to the figures it still shows.
 * Only when there is no good data for this path does `error` fire.
 */
export function useMarketData<T>(
  path: string,
  enabled: boolean,
  keys: SyncKey[],
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [revision, setRevision] = useState(0);
  // Which path the current `data` belongs to, so a failed load for a
  // new path never keeps showing the previous path's figures.
  const dataPath = useRef<string | null>(null);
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
          dataPath.current = path;
          setData(body);
          setError("");
          setRefreshError("");
        }
      } catch (caught) {
        if (!controller.signal.aborted) {
          if (dataPath.current === path) {
            setRefreshError(activityError(caught));
          } else {
            dataPath.current = null;
            setData(null);
            setError(activityError(caught));
          }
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
    refreshError,
    stale: Boolean(refreshError),
    loading: !data && !error,
    refresh: () => setRevision((r) => r + 1),
  };
}

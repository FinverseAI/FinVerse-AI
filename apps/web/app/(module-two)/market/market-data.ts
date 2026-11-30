"use client";

import { useEffect, useState } from "react";
import { useSyncedRefresh, type SyncKey } from "../../../lib/activity-sync";
import { activityError } from "../../(module-one)/dashboard/use-activity";

/**
 * Shared market data hook: fetch once, refetch on invalidation for
 * these keys, every 30s while the tab is visible, and once when a
 * hidden tab becomes visible again. (Realtime sync — no SSE on Netlify
 * functions.)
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
        const response = await fetch(path, {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(65000),
          ]),
        });
        const body = await response.json();
        if (!response.ok)
          throw new Error(body.message || "Unable to load market data.");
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

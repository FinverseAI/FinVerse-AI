"use client";

import { useCallback, useEffect, useState } from "react";
import { notifyChanged, type SyncKey } from "../../../lib/activity-sync.ts";
import {
  idempotencyHeaders,
  type SubmitOptions,
} from "../../../lib/idempotency.ts";

export class ActivityApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function activityRequest<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...options?.headers },
    signal: options?.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(20000)])
      : AbortSignal.timeout(20000),
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ActivityApiError(
      "The server returned an invalid response. Please try again.",
      response.status,
    );
  }
  if (!response.ok)
    throw new ActivityApiError(
      typeof data?.message === "string"
        ? data.message
        : "Unable to update your activity. Please try again.",
      response.status,
    );
  return data as T;
}

export function activityError(error: unknown) {
  return error instanceof Error &&
    error.name !== "TimeoutError" &&
    error.name !== "TypeError"
    ? error.message
    : "Unable to reach your account. Please try again.";
}

/** The state and actions `useActivity` returns, so a parent can own the fetch and pass it down. */
export type Activity<T extends { id: string }> = {
  items: T[];
  loading: boolean;
  error: string;
  retry: () => void;
  /** Refetch without flashing the loading state (background/sync refresh). */
  refresh: () => void;
  add: (input: Omit<T, "id">, options?: SubmitOptions) => Promise<T>;
  update: (id: string, input: Omit<T, "id">) => Promise<T>;
  /** Adds an already-saved item to the list without a request (for example a next bill the server created alongside a payment). */
  append: (item: T) => void;
  patch: (id: string, updater: (item: T) => T) => void;
  remove: (id: string) => Promise<void>;
};

export function useActivity<T extends { id: string }>(
  path: string,
  /**
   * Sync keys broadcast after a successful mutation (see
   * lib/activity-sync.ts for the map). Empty for read-only lists:
   * notifyChanged([]) is a no-op.
   */
  keys: SyncKey[] = [],
): Activity<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    activityRequest<T[]>(path, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data))
          throw new Error(
            "The server returned an invalid activity list. Please try again.",
          );
        if (active) {
          setItems(data);
          setError("");
        }
      })
      .catch((error: unknown) => {
        if (active) setError(activityError(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [path, revision]);

  const retry = useCallback(() => {
    setLoading(true);
    setError("");
    setRevision((value) => value + 1);
  }, []);
  // Background/sync refetch: same revision bump as retry, but the
  // loading state stays put, so a 30s poll never flashes spinners.
  const refresh = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);
  // B44 — a create POST carries one idempotency key per submit
  // intent (minted by the form, see lib/idempotency.ts). Without it
  // the forwarder mints a fresh UUID per request and a double-click
  // or a retry after a timeout creates the record twice.
  async function add(input: Omit<T, "id">, options?: SubmitOptions) {
    const saved = await activityRequest<T>(path, {
      method: "POST",
      headers: idempotencyHeaders(options?.idempotencyKey),
      body: JSON.stringify(input),
    });
    setItems((current) => [saved, ...current]);
    notifyChanged(keys);
    // Phase 4: the saved record carries the receipt reference.
    return saved;
  }
  async function update(id: string, input: Omit<T, "id">) {
    const saved = await activityRequest<T>(
      `${path}/${encodeURIComponent(id)}`,
      {
        method: "PUT",
        body: JSON.stringify(input),
      },
    );
    setItems((current) =>
      current.map((item) => (item.id === id ? saved : item)),
    );
    notifyChanged(keys);
    return saved;
  }
  function patch(id: string, updater: (item: T) => T) {
    setItems((current) =>
      current.map((item) => (item.id === id ? updater(item) : item)),
    );
  }
  function append(item: T) {
    setItems((current) => [item, ...current]);
  }
  async function remove(id: string) {
    try {
      await activityRequest(`${path}/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    } catch (error) {
      // A bill removed in another tab is already in the desired state.
      if (!(error instanceof ActivityApiError) || error.status !== 404)
        throw error;
    }
    setItems((current) => current.filter((item) => item.id !== id));
    // Runs for the 404-swallow too: already removed elsewhere is the
    // desired state, and other subscribers still need the refresh.
    notifyChanged(keys);
  }
  return {
    items,
    loading,
    error,
    retry,
    refresh,
    add,
    update,
    append,
    patch,
    remove,
  };
}

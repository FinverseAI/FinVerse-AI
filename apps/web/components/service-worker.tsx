"use client";

/**
 * Week 6 (21 Dec 2026): registers public/sw.js (installable app plus an
 * offline page; see that file for what it does and does not cache).
 * Production only, so local development never serves a stale page.
 */
import { useEffect } from "react";

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => undefined);
  }, []);
  return null;
}

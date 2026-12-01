"use client";

// Fix 10 — Awwwards "Page Transition": every route change enters
// with a short fade + 14px rise (350ms, expressive ease, see
// .fv-page-enter in globals.css). The wrapper re-mounts on the
// pathname, so the enter animation replays on each navigation.
//
// React's <ViewTransition> is NOT exported by the installed react
// 19.2.8 (verified: "ViewTransition" in react === false), so the
// Next docs' ViewTransition pattern can't be used until React is
// upgraded — this pathname-keyed enter is the no-dependency
// equivalent. The CSS fill is backwards-only, so no transform
// persists after the animation: a lingering transform would trap
// sticky/fixed descendants (hero morph, tour rail) inside a
// transformed ancestor. Search-only navigations keep the pathname,
// so they don't replay — and don't reset page state.
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export default function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="fv-page-enter">
      {children}
    </div>
  );
}

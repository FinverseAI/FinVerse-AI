"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Per-page customization (Vivek, 2 Dec 2026): a floating "Customize"
 * button on the right edge of every main page opens a drawer listing
 * that page's cards by title, each with a show/hide switch, plus a
 * "Reset to default" action. Hidden card ids persist in localStorage,
 * keyed per route (`finverse-page-cards:<route>`), so the choice
 * survives reloads.
 *
 * How it works: cards are discovered in the DOM by their
 * `data-fv-card` attribute (title) and stable `id`. Hiding is done
 * with a <style> rule, not by touching React state — a CSS rule
 * survives re-renders and re-mounts, and the page's own components
 * never need to know about customization. A `data-fv-card-sibling`
 * card is a section header (FvSectionHeader): hiding it hides the
 * whole section wrapper via `:has(> #id)`, so no empty gap is left
 * behind. Cards can stream in after data loads, so a
 * MutationObserver re-scans the DOM.
 *
 * Placement: right edge, below the "Ask FinVerse Agent" tag (which
 * is vertically centred) and above the bottom pill nav — the left
 * edge is taken by the SectionRail dots.
 */
type CustomizableCard = {
  id: string;
  title: string;
  section: boolean;
};

const STORAGE_PREFIX = "finverse-page-cards:";

function readHidden(route: string): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + route);
    if (!raw) return new Set<string>();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set<string>();
    return new Set(
      parsed.filter((value): value is string => typeof value === "string"),
    );
  } catch {
    return new Set<string>();
  }
}

export function PageCustomizer() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [cards, setCards] = useState<CustomizableCard[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [ready, setReady] = useState(false);

  // The stored hidden set is client-only (localStorage), so it loads
  // after paint (deferred via rAF — never a synchronous setState in
  // the effect body) — never a render-time read (no hydration
  // mismatch).
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setHidden(readHidden(pathname));
      setReady(true);
    });
    return () => cancelAnimationFrame(raf);
  }, [pathname]);

  useEffect(() => {
    const read = () => {
      const found = Array.from(
        document.querySelectorAll<HTMLElement>("[data-fv-card]"),
      )
        .filter((element) => element.id)
        .map((element) => ({
          id: element.id,
          title: element.dataset.fvCard ?? element.id,
          section: element.dataset.fvCardSibling === "true",
        }));
      setCards((previous) => {
        const signature = found.map((card) => card.id).join("|");
        const previousSignature = previous.map((card) => card.id).join("|");
        return signature === previousSignature ? previous : found;
      });
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname]);

  const toggle = useCallback(
    (id: string) => {
      setHidden((previous) => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        try {
          localStorage.setItem(
            STORAGE_PREFIX + pathname,
            JSON.stringify([...next]),
          );
        } catch {
          // Storage unavailable — the hide still applies for this visit.
        }
        return next;
      });
    },
    [pathname],
  );

  const reset = useCallback(() => {
    setHidden(new Set());
    try {
      localStorage.removeItem(STORAGE_PREFIX + pathname);
    } catch {
      // Storage unavailable — the reset still applies for this visit.
    }
  }, [pathname]);

  if (!ready) return null;

  const rules = [...hidden]
    .map((id) => {
      const card = cards.find((candidate) => candidate.id === id);
      // Section headers hide their whole wrapper (header + content),
      // so no empty gap is left behind.
      if (card?.section) {
        return `div:has(> #${CSS.escape(id)}) { display: none !important; }`;
      }
      // Editorial bands (2 Dec 2026): a card that is the ONLY
      // [data-fv-card] inside its band hides the whole band with it,
      // so no empty coloured strip is left behind. A band with
      // several cards keeps the band and hides just the card.
      if (typeof document !== "undefined") {
        const element = document.getElementById(id);
        const band = element?.closest(".fv-band");
        if (band) {
          const siblings = band.querySelectorAll(":scope > [data-fv-card]");
          if (siblings.length === 1) {
            return `.fv-band:has(> #${CSS.escape(id)}) { display: none !important; }`;
          }
        }
      }
      return `#${CSS.escape(id)} { display: none !important; }`;
    })
    .join("\n");

  return (
    <>
      {rules ? <style>{rules}</style> : null}
      <button
        type="button"
        aria-label="Customize this page"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="fv-customize-button"
      >
        <span aria-hidden="true" className="fv-customize-icon">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <line x1="4" y1="7" x2="20" y2="7" />
            <circle cx="9" cy="7" r="2.5" fill="currentColor" stroke="none" />
            <line x1="4" y1="17" x2="20" y2="17" />
            <circle cx="15" cy="17" r="2.5" fill="currentColor" stroke="none" />
          </svg>
        </span>
        <span aria-hidden="true" className="fv-customize-text">
          Customize
        </span>
      </button>
      {open ? (
        <>
          <div
            className="fv-customize-backdrop"
            aria-hidden="true"
            onClick={() => setOpen(false)}
          />
          <aside
            className="fv-customize-drawer"
            role="dialog"
            aria-label="Customize this page"
          >
            <div className="fv-customize-head">
              <div>
                <h2>Customize page</h2>
                <p>Show or hide the cards on this page.</p>
              </div>
              <button
                type="button"
                aria-label="Close customization panel"
                onClick={() => setOpen(false)}
                className="fv-customize-close"
              >
                ✕
              </button>
            </div>
            {cards.length === 0 ? (
              <p className="fv-customize-empty">
                No customizable cards on this page yet.
              </p>
            ) : (
              <ul className="fv-customize-list">
                {cards.map((card) => {
                  const isHidden = hidden.has(card.id);
                  return (
                    <li key={card.id}>
                      <span>{card.title}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={!isHidden}
                        aria-label={`Show ${card.title}`}
                        onClick={() => toggle(card.id)}
                        className="fv-customize-switch"
                        data-on={!isHidden}
                      >
                        <span aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <button
              type="button"
              onClick={reset}
              disabled={hidden.size === 0}
              className="fv-customize-reset"
            >
              Reset to default
            </button>
          </aside>
        </>
      ) : null}
    </>
  );
}

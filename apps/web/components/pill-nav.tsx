"use client";

/**
 * Phase 1 — Forest & Volt shell: the floating pill nav (plan v1.0 §4/§6,
 * Poulo pattern) replaces BOTH contextual sidebars. One centred floating
 * pill on desktop — the ten destinations, a black/volt "Add money" pill
 * attached, and a Customise mode that owns the old sidebar pin / move /
 * hide controls. On mobile the pill becomes a bottom tab bar (Velto):
 * the active item is a solid volt pill, the rest live in a More sheet.
 * A left-edge section rail marks the current section on long pages.
 *
 * Active nav = volt (DESIGN.md token table: volt is "one primary action
 * per screen, active nav, key words"); the plan's "solid dark pill" for
 * the mobile active tab maps to the same volt treatment.
 *
 * Shell fit (Fix 1, 1 Dec 2026): the pill's intrinsic width is ~1199px
 * (ten destinations + Add money + Customise), so below ~1200px it used
 * to overflow the viewport on both edges — the F logo and the first
 * destinations were cut off (measured: left -95px at 1024px, -223px at
 * 768px) with no scrollbar to reach them, because fixed elements never
 * extend the document scroll area. The nav is now capped at the
 * viewport width and only the destination links live in a scrollable
 * region (`fv-pill-nav-items`); the logo, Add money and Customise stay
 * pinned outside it so their upward menus are never clipped by the
 * scroll container. At >=1200px nothing changes: the pill keeps its
 * natural width and every destination is visible at once.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Icon } from "../app/(module-one)/dashboard/ui";
import {
  ADD_ACTIONS,
  EMPTY_NAV_PREFS,
  PILL_NAV_ITEMS,
  isNavItemActive,
  orderNavItems,
  readNavPrefs,
  useOverdueBills,
  writeNavPrefs,
  type NavPrefs,
  type PillNavItem,
} from "../lib/nav-prefs";

type NavLocation = { pathname: string; hash: string };

function useNavLocation(propPathname?: string, propHash?: string): NavLocation {
  const routedPathname = usePathname();
  const [hash, setHash] = useState("");
  useEffect(() => {
    if (propHash !== undefined) return;
    const sync = () => setHash(window.location.hash);
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [propHash]);
  return {
    pathname: propPathname ?? routedPathname ?? "/",
    hash: propHash ?? hash,
  };
}

function useDismissOnOutside(
  open: boolean,
  onDismiss: () => void,
): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onDismiss();
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, onDismiss]);
  return ref;
}

/** The pin / move / hide controls — the sidebar Customise mode's new home. */
function CustomisePanel({
  prefs,
  onPrefs,
  onDone,
}: {
  prefs: NavPrefs;
  onPrefs: (next: NavPrefs) => void;
  onDone: () => void;
}) {
  const ordered = orderNavItems(PILL_NAV_ITEMS, prefs);
  const hidden = PILL_NAV_ITEMS.filter((item) =>
    prefs.hidden.includes(item.label),
  );
  function move(label: string, direction: -1 | 1) {
    const labels = ordered.map((item) => item.label);
    const index = labels.indexOf(label);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= labels.length) return;
    const next = [...labels];
    [next[index], next[target]] = [next[target]!, next[index]!];
    onPrefs({ ...prefs, order: next });
  }
  return (
    <div
      role="dialog"
      aria-label="Customise navigation"
      className="absolute bottom-full left-1/2 mb-3 w-80 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-[22px] border border-fv-hairline bg-fv-paper p-3 text-left text-fv-ink shadow-[0_16px_40px_rgba(18,45,40,0.25)]"
    >
      <div className="flex items-center justify-between px-2 pt-1 pb-2">
        <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
          Customise navigation
        </p>
        <button
          type="button"
          onClick={onDone}
          className="rounded-full px-2 py-1 text-xs font-semibold text-fv-ink hover:bg-fv-sage/40"
        >
          Done
        </button>
      </div>
      <ul className="space-y-0.5">
        {ordered.map((item) => {
          const pinned = prefs.pinned.includes(item.label);
          return (
            <li
              key={item.id}
              className="flex items-center gap-1 rounded-xl px-2 py-1.5 text-sm"
            >
              <Icon
                name={item.icon}
                className="size-4 shrink-0 text-fv-muted"
              />
              <span className="min-w-0 flex-1 truncate font-medium">
                {item.label}
              </span>
              {pinned && (
                <span aria-label="Pinned" title="Pinned" className="text-xs">
                  ◆
                </span>
              )}
              <span className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  aria-label={`Move ${item.label} up`}
                  onClick={() => move(item.label, -1)}
                  className="rounded px-1.5 py-0.5 text-xs text-fv-muted hover:text-fv-ink"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${item.label} down`}
                  onClick={() => move(item.label, 1)}
                  className="rounded px-1.5 py-0.5 text-xs text-fv-muted hover:text-fv-ink"
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={
                    pinned ? `Unpin ${item.label}` : `Pin ${item.label} to top`
                  }
                  aria-pressed={pinned}
                  onClick={() =>
                    onPrefs({
                      ...prefs,
                      pinned: pinned
                        ? prefs.pinned.filter((label) => label !== item.label)
                        : [...prefs.pinned, item.label],
                    })
                  }
                  className="rounded px-1.5 py-0.5 text-xs text-fv-muted hover:text-fv-ink"
                >
                  {pinned ? "Unpin" : "Pin"}
                </button>
                <button
                  type="button"
                  aria-label={`Hide ${item.label} from navigation`}
                  onClick={() =>
                    onPrefs({
                      ...prefs,
                      hidden: [...prefs.hidden, item.label],
                    })
                  }
                  className="rounded px-1.5 py-0.5 text-xs text-fv-muted hover:text-fv-ink"
                >
                  Hide
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {hidden.length > 0 && (
        <div className="mt-2 border-t border-fv-hairline pt-2">
          <p className="px-2 pb-1 font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
            Hidden
          </p>
          {hidden.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() =>
                onPrefs({
                  ...prefs,
                  hidden: prefs.hidden.filter((label) => label !== item.label),
                })
              }
              className="block w-full rounded-lg px-3 py-1.5 text-left text-xs text-fv-muted hover:bg-fv-sage/40 hover:text-fv-ink"
            >
              Show {item.label}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={() => onPrefs({ ...EMPTY_NAV_PREFS })}
        className="mt-2 w-full rounded-full border border-fv-hairline px-3 py-2 text-xs font-semibold text-fv-ink hover:bg-fv-sage/40"
      >
        Reset to default
      </button>
    </div>
  );
}

export function PillNav({
  pathname: pathnameProp,
  hash: hashProp,
  onOpenPalette,
}: {
  pathname?: string;
  hash?: string;
  onOpenPalette: () => void;
}) {
  const { pathname, hash } = useNavLocation(pathnameProp, hashProp);
  const overdue = useOverdueBills();
  const [prefs, setPrefs] = useState<NavPrefs>(() => readNavPrefs());
  const [customising, setCustomising] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const customiseRef = useDismissOnOutside(customising, () =>
    setCustomising(false),
  );
  const addRef = useDismissOnOutside(addOpen, () => setAddOpen(false));

  function savePrefs(next: NavPrefs) {
    setPrefs(next);
    writeNavPrefs(next);
  }

  const items = orderNavItems(PILL_NAV_ITEMS, prefs);
  return (
    <nav
      aria-label="FinVerse navigation"
      className="fv-pill-nav fixed bottom-10 left-1/2 z-40 hidden max-w-[calc(100vw-1rem)] -translate-x-1/2 md:block"
    >
      <div className="relative flex items-center gap-0.5 rounded-full border border-fv-hairline bg-fv-ink p-1.5 shadow-[0_16px_40px_rgba(18,45,40,0.28)]">
        <Link
          href="/dashboard"
          aria-label="FinVerse home"
          className="fv-on-volt mr-1 grid size-8 shrink-0 place-items-center rounded-full bg-fv-volt font-fv-serif text-base font-bold"
        >
          F
        </Link>
        <div className="fv-pill-nav-items flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((item) => {
            const active = isNavItemActive(item, pathname, hash);
            const badge = item.id === "bills" && overdue > 0 ? overdue : null;
            return (
              <Link
                key={item.id}
                href={item.hash ? `${item.href}${item.hash}` : item.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "fv-on-volt bg-fv-volt font-bold"
                    : "text-fv-canvas/70 hover:text-fv-canvas"
                }`}
              >
                <Icon name={item.icon} className="size-4" />
                {item.label}
                {badge != null && (
                  <span
                    aria-label={`${badge} overdue bills`}
                    className="fv-on-volt grid size-4 place-items-center rounded-full bg-fv-volt text-[10px] font-bold"
                  >
                    {badge > 9 ? "9+" : badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
        <span
          aria-hidden="true"
          className="mx-1 h-6 w-px shrink-0 bg-fv-canvas/20"
        />
        <div className="relative shrink-0" ref={addRef}>
          <button
            type="button"
            aria-label="Add money"
            aria-expanded={addOpen}
            aria-haspopup="menu"
            onClick={() => {
              setAddOpen((value) => !value);
              setCustomising(false);
            }}
            className="fv-on-volt flex items-center gap-1.5 rounded-full bg-fv-volt px-3.5 py-2 text-xs font-bold whitespace-nowrap"
          >
            <Icon name="plus" className="size-4" />
            Add money
          </button>
          {addOpen && (
            <div
              role="menu"
              className="absolute right-0 bottom-full mb-3 w-56 rounded-2xl border border-fv-hairline bg-fv-paper p-1.5 text-fv-ink shadow-[0_16px_40px_rgba(18,45,40,0.25)]"
            >
              {ADD_ACTIONS.map((action) => (
                <a
                  key={action.label}
                  role="menuitem"
                  href={action.href}
                  onClick={() => setAddOpen(false)}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-fv-sage/40"
                >
                  <Icon name="plus" className="size-3.5 text-fv-muted" />
                  {action.label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  setAddOpen(false);
                  onOpenPalette();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-fv-muted hover:bg-fv-sage/40 hover:text-fv-ink"
              >
                <Icon name="search" className="size-3.5" />
                All actions… (⌘K)
              </button>
            </div>
          )}
        </div>
        <div className="relative shrink-0" ref={customiseRef}>
          <button
            type="button"
            aria-label="Customise navigation"
            aria-expanded={customising}
            onClick={() => {
              setCustomising((value) => !value);
              setAddOpen(false);
            }}
            className={`grid size-8 place-items-center rounded-full transition-colors ${
              customising
                ? "bg-fv-canvas/20 text-fv-canvas"
                : "text-fv-canvas/70 hover:text-fv-canvas"
            }`}
          >
            <Icon name="edit" className="size-4" />
          </button>
          {customising && (
            <CustomisePanel
              prefs={prefs}
              onPrefs={savePrefs}
              onDone={() => setCustomising(false)}
            />
          )}
        </div>
      </div>
    </nav>
  );
}

const TAB_ITEMS: readonly PillNavItem[] = [
  { id: "dashboard", label: "Dashboard", href: "/dashboard", icon: "grid" },
  {
    id: "transactions",
    label: "Transactions",
    href: "/transactions",
    icon: "card",
  },
  { id: "bills", label: "Bills", href: "/bills", icon: "calendar" },
  { id: "market", label: "Market", href: "/market", icon: "chart" },
];

const MORE_ITEMS: readonly PillNavItem[] = [
  { id: "goals", label: "Goals", href: "/goals", icon: "pig" },
  {
    id: "portfolio",
    label: "Portfolio",
    href: "/market/portfolio",
    icon: "pie",
  },
  {
    id: "screener",
    label: "Screener",
    href: "/market/screener",
    icon: "filter",
  },
  {
    id: "readiness",
    label: "Readiness",
    href: "/readiness",
    icon: "target",
  },
  { id: "planning", label: "Planning", href: "/planning", icon: "wallet" },
  {
    id: "ai-chat",
    label: "AI Chat",
    href: "/dashboard",
    hash: "#insights",
    icon: "bulb",
  },
];

export function MobileTabBar({
  pathname: pathnameProp,
  hash: hashProp,
}: {
  pathname?: string;
  hash?: string;
}) {
  const { pathname, hash } = useNavLocation(pathnameProp, hashProp);
  const overdue = useOverdueBills();
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className="fv-mobile-nav fixed inset-x-0 bottom-0 z-40 flex border-t border-fv-hairline bg-fv-paper pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {TAB_ITEMS.map((item) => {
          const active = isNavItemActive(item, pathname, hash);
          const badge = item.id === "bills" && overdue > 0 ? overdue : null;
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className="relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px]"
            >
              <span
                className={`flex flex-col items-center gap-0.5 rounded-full px-3 py-1 ${
                  active
                    ? "fv-on-volt bg-fv-volt font-semibold"
                    : "text-fv-muted"
                }`}
              >
                <Icon name={item.icon} className="size-5" />
                {item.label}
              </span>
              {badge != null && (
                <span
                  aria-label={`${badge} overdue bills`}
                  className="fv-on-volt absolute top-1 right-1/2 translate-x-4 rounded-full bg-fv-volt px-1 text-[10px] font-bold"
                >
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </Link>
          );
        })}
        <button
          type="button"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((value) => !value)}
          className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] text-fv-muted"
        >
          <span className="flex flex-col items-center gap-0.5 rounded-full px-3 py-1">
            <Icon name="grid" className="size-5" />
            More
          </span>
        </button>
      </nav>
      {moreOpen && (
        <div
          role="dialog"
          aria-label="More pages"
          className="fixed inset-x-0 bottom-0 z-50 rounded-t-[22px] border-t border-fv-hairline bg-fv-paper p-4 text-fv-ink shadow-[0_-16px_40px_rgba(18,45,40,0.25)] md:hidden"
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-fv-muted uppercase">
              More
            </p>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMoreOpen(false)}
              className="grid size-8 place-items-center rounded-full border border-fv-hairline text-fv-muted hover:text-fv-ink"
            >
              <Icon name="close" className="size-4" />
            </button>
          </div>
          {MORE_ITEMS.map((item) => (
            <Link
              key={item.id}
              href={item.hash ? `${item.href}${item.hash}` : item.href}
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm hover:bg-fv-sage/40"
            >
              <Icon name={item.icon} className="size-4 text-fv-muted" />
              {item.label}
            </Link>
          ))}
          <Link
            href="/settings"
            onClick={() => setMoreOpen(false)}
            className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-fv-muted hover:bg-fv-sage/40 hover:text-fv-ink"
          >
            <Icon name="user" className="size-4" />
            Settings
          </Link>
        </div>
      )}
    </>
  );
}

/**
 * Left-edge section rail for long pages. It reads the page's
 * [data-fv-section] landmarks (id + label) and marks the one in view.
 * Pages without landmarks render no rail.
 *
 * Fix 8 (1 Dec 2026) — the rail is `fixed`, so it never reserves
 * layout space, and the old 12rem body inset that "cleared" it only
 * pushed page content right of centre. The rail is therefore
 * dots-only below 1944px: at 1792px the centred content column
 * starts at x≈96 while the labels reach x≈156, so labels would sit
 * on top of the cards' left edge. The labels return at >=1944px,
 * where the centred column starts at x>=172 (56 + (vw-1712)/2) and
 * clears the 156px rail with room to spare. The label text stays in
 * the accessibility tree at every width (sr-only, not display:none),
 * so the links keep their accessible names.
 *
 * Fix 6 (follow-up, 1 Dec 2026) — the rail sits at left-6, not
 * left-4: at left-4 the 8px dots centred on the border line (x≈12)
 * hugged the viewport edge so closely they read as half off-screen
 * in Vivek's 1792px screenshot. At left-6 the dots sit at x≈20,
 * clearly inside the viewport, still far clear of the content
 * column (x≈96).
 */
export function SectionRail() {
  const pathname = usePathname();
  const [sections, setSections] = useState<{ id: string; label: string }[]>([]);
  const [activeId, setActiveId] = useState("");

  useEffect(() => {
    // The landmarks render with the page, so the rail reads them after
    // paint (deferred via rAF — never a synchronous setState in the
    // effect body) and re-reads them on every route change. They can
    // also stream in AFTER the shell hydrates, so a MutationObserver
    // re-reads whenever nodes arrive; the signature guard keeps the
    // re-read a no-op once the landmarks are settled.
    let raf = 0;
    let observer: IntersectionObserver | null = null;
    let lastSignature = "";
    const read = () => {
      const elements = Array.from(
        document.querySelectorAll<HTMLElement>("[data-fv-section]"),
      ).filter((element) => element.id);
      const signature = elements.map((element) => element.id).join("|");
      if (signature === lastSignature) return;
      lastSignature = signature;
      const found = elements.map((element) => ({
        id: element.id,
        label: element.dataset.fvSection ?? element.id,
      }));
      setSections(found);
      if (found.length === 0) return;
      setActiveId(found[0]?.id ?? "");
      observer?.disconnect();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) setActiveId(entry.target.id);
          }
        },
        { rootMargin: "-25% 0px -60% 0px" },
      );
      elements.forEach((element) => observer?.observe(element));
    };
    raf = requestAnimationFrame(read);
    const mutations = new MutationObserver(() => read());
    mutations.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(raf);
      mutations.disconnect();
      observer?.disconnect();
    };
  }, [pathname]);

  if (sections.length === 0) return null;
  return (
    <nav
      aria-label="Page sections"
      className="fixed top-1/2 left-6 z-30 hidden -translate-y-1/2 xl:block"
    >
      <ul className="space-y-3 border-l border-fv-hairline pl-3">
        {sections.map((section) => {
          const active = section.id === activeId;
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                aria-current={active ? "true" : undefined}
                className={`group flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] uppercase transition-colors ${
                  active
                    ? "font-semibold text-fv-ink"
                    : "text-fv-muted hover:text-fv-ink"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`-ml-[17px] size-2 shrink-0 rounded-full border ${
                    active
                      ? "border-fv-volt bg-fv-volt"
                      : "border-fv-muted bg-fv-canvas group-hover:border-fv-ink"
                  }`}
                />
                <span className="sr-only min-[1944px]:not-sr-only">
                  {section.label}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

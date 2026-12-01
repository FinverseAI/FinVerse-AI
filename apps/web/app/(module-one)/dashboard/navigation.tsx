"use client";

/**
 * App navigation (revamp items 16, 18, 23): labelled 240px sidebar,
 * collapsible to a 64px rail, customisable (pin / reorder / hide,
 * localStorage first), bills overdue badge. The exports keep the exact
 * props agent B's dashboard shell uses (WorkspaceRail, Sidebar, Header,
 * ProfileMenu, useWorkspaceTheme) so existing call sites keep working.
 */
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { AuthUser } from "../../../auth/types";
import {
  workspaceThemeCookie,
  type WorkspaceTheme,
} from "../../../lib/workspace-theme";
import { Icon, type IconName } from "./ui";
import { shiftMonth } from "./spending-data";
import styles from "./dashboard.module.css";
import type { Bill } from "./upcoming-bills";

type HeaderProps = {
  month: string;
  onMonth: (month: string) => void;
  query: string;
  onQuery: (query: string) => void;
  onSearch: () => void;
  onAdd: () => void;
  onNotifications: () => void;
  /** Bills needing attention (overdue or due within a week); shows a badge on the bell. */
  notificationCount?: number;
};

type ProfileMenuProps = {
  user?: AuthUser;
  onSignOut: () => void;
  isSigningOut: boolean;
  signOutError: string;
  placement?: "toolbar" | "rail";
};

export function ProfileMenu({
  user,
  onSignOut,
  isSigningOut,
  signOutError,
  placement = "toolbar",
}: ProfileMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const signOut = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [isOpen]);
  const name = user?.name || user?.email || "Profile";
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className="relative"
      ref={menu}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setIsOpen(false);
          trigger.current?.focus();
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          if (!isOpen) {
            setIsOpen(true);
            requestAnimationFrame(() => signOut.current?.focus());
          } else if (event.target === trigger.current) signOut.current?.focus();
          else trigger.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setIsOpen(false);
      }}
    >
      <button
        type="button"
        ref={trigger}
        aria-label="Open profile menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="grid size-8 place-items-center overflow-hidden rounded-full border border-dash-border bg-dash-raised text-xs font-semibold text-dash-text transition-colors hover:border-dash-accent/60"
      >
        {user?.image && placement !== "rail" ? (
          <Image
            src={user.image}
            alt=""
            width={32}
            height={32}
            unoptimized
            className="size-full object-cover"
          />
        ) : (
          initials
        )}
      </button>

      {isOpen && (
        <div
          className={`absolute z-30 w-56 rounded-xl border border-dash-border bg-dash-surface p-1.5 ${placement === "rail" ? styles.railMenu : "right-0 top-10"}`}
        >
          <div className="border-b border-dash-border px-3 py-2.5">
            <p className="truncate text-xs font-medium text-dash-text">
              {name}
            </p>
            {user?.email && (
              <p className="mt-1 truncate text-xs text-dash-muted">
                {user.email}
              </p>
            )}
          </div>
          <a
            href="/settings"
            className="mt-1 block rounded-lg px-3 py-2 text-xs text-dash-muted transition-colors hover:bg-dash-raised hover:text-dash-text"
          >
            Profile
          </a>
          <a
            href="/settings"
            className="block rounded-lg px-3 py-2 text-xs text-dash-muted transition-colors hover:bg-dash-raised hover:text-dash-text"
          >
            Settings
          </a>
          <button
            type="button"
            ref={signOut}
            onClick={onSignOut}
            disabled={isSigningOut}
            className="mt-1 flex w-full items-center rounded-lg px-3 py-2 text-left text-xs text-dash-muted transition-colors hover:bg-dash-raised hover:text-dash-text disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSigningOut ? "Logging out..." : "Log out"}
          </button>
          {signOutError && (
            <p role="alert" className="px-3 pb-1 pt-1 text-xs text-dash-red">
              {signOutError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function Header({
  month,
  onMonth,
  query,
  onQuery,
  onSearch,
  onAdd,
  onNotifications,
  notificationCount = 0,
}: HeaderProps) {
  return (
    <section
      aria-label="FinVerse activity tools"
      className={styles.activityTools}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="dash-icon-button !size-8 !min-w-8"
            aria-label="Previous month"
            disabled={month <= "1900-01"}
            onClick={() => onMonth(shiftMonth(month, -1))}
          >
            <Icon name="left" className="size-3.5" />
          </button>
          <label className="relative">
            <span className="mr-2 text-xs text-dash-muted">Activity month</span>
            <input
              type="month"
              min="1900-01"
              max="9999-12"
              value={month}
              onChange={(event) => {
                if (
                  event.target.validity.valid &&
                  /^\d{4}-\d{2}$/.test(event.target.value)
                )
                  onMonth(event.target.value);
              }}
              className="dash-input py-2 text-xs text-dash-muted"
            />
          </label>
          <button
            type="button"
            className="dash-icon-button !size-8 !min-w-8"
            aria-label="Next month"
            disabled={month >= "9999-12"}
            onClick={() => onMonth(shiftMonth(month, 1))}
          >
            <Icon name="right" className="size-3.5" />
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSearch();
          }}
          className="surface-inset flex h-10 min-w-36 flex-1 items-center gap-2 border border-dash-border px-3"
        >
          <Icon name="search" className="size-4 shrink-0 text-dash-muted" />
          <input
            aria-label="Search transactions"
            placeholder="Search transactions…"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            className="min-w-0 w-full bg-transparent text-xs outline-none placeholder:text-dash-muted"
          />
          <button type="submit" className="text-xs text-dash-text">
            Search
          </button>
        </form>
        <button
          className="dash-icon-button relative"
          aria-label={
            notificationCount > 0
              ? `Notifications, ${notificationCount} bill${notificationCount === 1 ? "" : "s"} need${notificationCount === 1 ? "s" : ""} attention`
              : "Notifications"
          }
          onClick={onNotifications}
        >
          <Icon name="bell" />
          {notificationCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-dash-accent px-1 text-xs font-semibold text-dash-bg"
            >
              {notificationCount > 9 ? "9+" : notificationCount}
            </span>
          )}
        </button>
        <button
          className="dash-primary h-8 gap-1.5 px-3 max-sm:ml-auto"
          onClick={onAdd}
        >
          <Icon name="plus" className="size-3.5" />
          Add transaction
        </button>
      </div>
    </section>
  );
}

type RailItem = {
  label: string;
  icon: IconName;
  active?: boolean;
  /** Sidebar section heading, e.g. "Money". Items without one share a group. */
  section?: string;
} & ({ href: string } | { action: () => void });

type RailControls = {
  user?: AuthUser;
  onSignOut?: () => void;
  isSigningOut?: boolean;
  signOutError?: string;
  theme: WorkspaceTheme;
  onToggleTheme: () => void;
};

export function useWorkspaceTheme(initialTheme: WorkspaceTheme) {
  const [theme, setTheme] = useState(initialTheme);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.cookie = `${workspaceThemeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.cookie = `${workspaceThemeCookie}=; Path=/dashboard; Max-Age=0; SameSite=Lax`;
    try {
      window.localStorage.setItem("finverse-theme", next);
    } catch {
      // Non-fatal.
    }
    document.documentElement.dataset.theme = next;
    setTheme(next);
  }

  return { theme, toggleTheme };
}

const SIDEBAR_COLLAPSED_KEY = "finverse-sidebar-collapsed";
const SIDEBAR_PREFS_KEY = "finverse-sidebar-prefs";

type SidebarPrefs = {
  pinned: string[];
  hidden: string[];
  order: string[];
};

function readSidebarPrefs(): SidebarPrefs {
  try {
    if (typeof window === "undefined")
      return { pinned: [], hidden: [], order: [] };
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(SIDEBAR_PREFS_KEY) ?? "{}",
    );
    if (parsed && typeof parsed === "object") {
      const { pinned, hidden, order } = parsed as Partial<SidebarPrefs>;
      return {
        pinned: Array.isArray(pinned)
          ? pinned.filter((x) => typeof x === "string")
          : [],
        hidden: Array.isArray(hidden)
          ? hidden.filter((x) => typeof x === "string")
          : [],
        order: Array.isArray(order)
          ? order.filter((x) => typeof x === "string")
          : [],
      };
    }
  } catch {
    // Corrupt prefs: start from defaults.
  }
  return { pinned: [], hidden: [], order: [] };
}

function useOverdueBills(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    fetch("/api/bills", { credentials: "same-origin", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : []))
      .then((bills: Bill[]) => {
        const today = new Date().toISOString().slice(0, 10);
        setCount(
          bills.filter(
            (bill) =>
              bill.dueDate < today && (bill.paidTotal ?? 0) < bill.amount,
          ).length,
        );
      })
      .catch(() => {
        // Badge is a nicety; a failed fetch hides it instead of erroring.
      });
  }, []);
  return count;
}

export function WorkspaceRail({
  items,
  brandHref,
  brandLabel,
  navigationLabel,
  user,
  onSignOut,
  isSigningOut = false,
  signOutError = "",
  theme,
  onToggleTheme,
}: RailControls & {
  items: readonly RailItem[];
  brandHref: string;
  brandLabel: string;
  navigationLabel: string;
}) {
  const themeAction = theme === "dark" ? "Light mode" : "Dark mode";
  const overdueBills = useOverdueBills();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return (
        typeof window !== "undefined" &&
        window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true"
      );
    } catch {
      return false;
    }
  });
  const [customising, setCustomising] = useState(false);
  const [prefs, setPrefs] = useState<SidebarPrefs>(() => readSidebarPrefs());

  function savePrefs(next: SidebarPrefs) {
    setPrefs(next);
    try {
      window.localStorage.setItem(SIDEBAR_PREFS_KEY, JSON.stringify(next));
    } catch {
      // Non-fatal.
    }
  }

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    if (next) setCustomising(false);
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
    } catch {
      // Non-fatal.
    }
  }

  const visible = items.filter((item) => !prefs.hidden.includes(item.label));
  const ordered = [...visible].sort((a, b) => {
    const aPinned = prefs.pinned.includes(a.label);
    const bPinned = prefs.pinned.includes(b.label);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    const aOrder = prefs.order.indexOf(a.label);
    const bOrder = prefs.order.indexOf(b.label);
    if (aOrder !== -1 && bOrder !== -1) return aOrder - bOrder;
    if (aOrder !== -1) return -1;
    if (bOrder !== -1) return 1;
    return 0;
  });
  const hiddenItems = items.filter((item) => prefs.hidden.includes(item.label));

  function move(label: string, direction: -1 | 1) {
    const labels = ordered.map((item) => item.label);
    const index = labels.indexOf(label);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= labels.length) return;
    const next = [...labels];
    [next[index], next[target]] = [next[target]!, next[index]!];
    savePrefs({ ...prefs, order: next });
  }

  return (
    <aside
      className={styles.trackerRail}
      data-collapsed={collapsed || undefined}
    >
      <a href={brandHref} aria-label={brandLabel} className={styles.railBrand}>
        <span className="brand-mark grid size-8 place-items-center text-sm font-semibold">
          F
        </span>
        <span className={styles.railBrandText}>FinVerse</span>
      </a>
      <nav aria-label={navigationLabel}>
        {ordered.map((item, index) => {
          const className = `${styles.railButton} ${item.active ? styles.railActive : ""}`;
          const badge =
            item.label === "Bills" && overdueBills > 0 ? overdueBills : null;
          const sectionHeading =
            item.section && item.section !== ordered[index - 1]?.section
              ? item.section
              : null;
          const pinned = prefs.pinned.includes(item.label);
          const inner = (
            <>
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {badge != null && (
                <span
                  aria-label={`${badge} overdue bill${badge === 1 ? "" : "s"}`}
                  className="ml-auto rounded-full bg-dash-red px-1.5 py-0.5 text-[10px] font-semibold text-dash-bg"
                >
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
              {pinned && (
                <span
                  aria-label="Pinned"
                  title="Pinned"
                  className="text-dash-accent"
                >
                  ◆
                </span>
              )}
            </>
          );
          return (
            <div key={item.label}>
              {sectionHeading && !collapsed && (
                <p className={styles.railSection}>{sectionHeading}</p>
              )}
              <div className="flex items-center gap-1">
                {"href" in item ? (
                  <a
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={item.active ? "page" : undefined}
                    className={`${className} min-w-0 flex-1`}
                  >
                    {inner}
                  </a>
                ) : (
                  <button
                    type="button"
                    title={item.label}
                    aria-label={item.label}
                    className={`${className} min-w-0 flex-1`}
                    onClick={item.action}
                  >
                    {inner}
                  </button>
                )}
                {customising && !collapsed && (
                  <span className="flex shrink-0 items-center">
                    <button
                      type="button"
                      aria-label={`Move ${item.label} up`}
                      onClick={() => move(item.label, -1)}
                      className="rounded px-1 text-xs text-dash-muted hover:text-dash-text"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${item.label} down`}
                      onClick={() => move(item.label, 1)}
                      className="rounded px-1 text-xs text-dash-muted hover:text-dash-text"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={
                        pinned
                          ? `Unpin ${item.label}`
                          : `Pin ${item.label} to top`
                      }
                      aria-pressed={pinned}
                      onClick={() =>
                        savePrefs({
                          ...prefs,
                          pinned: pinned
                            ? prefs.pinned.filter(
                                (label) => label !== item.label,
                              )
                            : [...prefs.pinned, item.label],
                        })
                      }
                      className="rounded px-1 text-xs text-dash-muted hover:text-dash-text"
                    >
                      {pinned ? "Unpin" : "Pin"}
                    </button>
                    <button
                      type="button"
                      aria-label={`Hide ${item.label} from sidebar`}
                      onClick={() =>
                        savePrefs({
                          ...prefs,
                          hidden: [...prefs.hidden, item.label],
                        })
                      }
                      className="rounded px-1 text-xs text-dash-muted hover:text-dash-text"
                    >
                      Hide
                    </button>
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {customising && hiddenItems.length > 0 && (
          <div className="mt-2 border-t border-dash-border pt-2">
            <p className={styles.railSection}>Hidden</p>
            {hiddenItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() =>
                  savePrefs({
                    ...prefs,
                    hidden: prefs.hidden.filter(
                      (label) => label !== item.label,
                    ),
                  })
                }
                className="block w-full rounded-lg px-3 py-1.5 text-left text-xs text-dash-muted hover:bg-dash-raised hover:text-dash-text"
              >
                Show {item.label}
              </button>
            ))}
          </div>
        )}
      </nav>
      <div className={styles.railFooter}>
        <button
          type="button"
          aria-label={
            collapsed ? "Expand sidebar" : "Collapse sidebar to icons"
          }
          aria-expanded={!collapsed}
          onClick={toggleCollapsed}
          className={styles.railFooterButton}
        >
          <Icon name={collapsed ? "right" : "left"} className="size-4" />
          <span>{collapsed ? "Expand" : "Collapse"}</span>
        </button>
        {!collapsed && (
          <button
            type="button"
            aria-label="Customise sidebar"
            aria-expanded={customising}
            onClick={() => setCustomising((value) => !value)}
            className={styles.railFooterButton}
          >
            <Icon name="edit" className="size-4" />
            <span>{customising ? "Done" : "Customise"}</span>
          </button>
        )}
        {customising && !collapsed && (
          <button
            type="button"
            onClick={() => savePrefs({ pinned: [], hidden: [], order: [] })}
            className={styles.railFooterButton}
          >
            <Icon name="close" className="size-4" />
            <span>Reset to default</span>
          </button>
        )}
        {onSignOut && (
          <ProfileMenu
            user={user}
            onSignOut={onSignOut}
            isSigningOut={isSigningOut}
            signOutError={signOutError}
            placement="rail"
          />
        )}
        <button
          type="button"
          className={styles.themeButton}
          title={themeAction}
          onClick={onToggleTheme}
        >
          <span className="sr-only">{themeAction}</span>
        </button>
      </div>
    </aside>
  );
}

export function Sidebar({
  onTransactions,
  onReport,
  ...controls
}: RailControls & {
  onTransactions: () => void;
  onReport: () => void;
}) {
  return (
    <WorkspaceRail
      {...controls}
      brandHref="#overview"
      brandLabel="Personal Finance dashboard"
      navigationLabel="Dashboard navigation"
      items={[
        {
          label: "Dashboard",
          icon: "grid",
          href: "#overview",
          active: true,
          section: "Money",
        },
        {
          label: "Transactions",
          icon: "card",
          action: onTransactions,
          section: "Money",
        },
        { label: "Bills", icon: "calendar", href: "/bills", section: "Money" },
        { label: "Goals", icon: "pig", href: "/goals", section: "Money" },
        { label: "Debts", icon: "card", href: "/debts", section: "Money" },
        { label: "Market", icon: "chart", href: "/market", section: "Markets" },
        {
          label: "Portfolio",
          icon: "pie",
          href: "/market/portfolio",
          section: "Markets",
        },
        {
          label: "Watchlist",
          icon: "target",
          href: "/market/watchlist",
          section: "Markets",
        },
        {
          label: "Ask FinVerse",
          icon: "bulb",
          href: "#insights",
          section: "Intelligence",
        },
        {
          label: "Readiness",
          icon: "target",
          href: "/readiness",
          section: "Intelligence",
        },
        {
          label: "Planning",
          icon: "wallet",
          href: "/planning",
          section: "Intelligence",
        },
        { label: "Reports", icon: "file", action: onReport },
      ]}
    />
  );
}

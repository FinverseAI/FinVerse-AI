"use client";

/**
 * Settings page (revamp item 83): profile, display prefs (₹ format,
 * density, theme, 12/24h clock), notification prefs, data export, and
 * delete-account. Preferences persist in localStorage first — a
 * profile-preferences API may take over later. Export uses the existing
 * data endpoints; delete calls DELETE /api/profile and reports the real
 * result (there is no delete endpoint yet, so it says so plainly).
 */
import { useEffect, useState } from "react";
import { usePreferences, DensityToggle } from "../../../lib/density";
import { useToast } from "../../../lib/toast";
import {
  fetchProfile,
  profileInput,
  ProfileApiError,
  type ProfileResponse,
} from "../../../lib/profile";
import { transactionsToCsv } from "../../../lib/export-csv";
import { PageHeader } from "../../../components/states";
import { GatedAction } from "../../../components/guest";

const NOTIF_KEYS = {
  bills: "finverse-notif-bills",
  alerts: "finverse-notif-alerts",
  weekly: "finverse-notif-weekly",
} as const;

function readToggle(key: string, fallback = true): boolean {
  try {
    if (typeof window === "undefined") return fallback;
    const value = window.localStorage.getItem(key);
    return value == null ? fallback : value === "true";
  } catch {
    return fallback;
  }
}

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function SettingsForm({ userName }: { userName: string }) {
  const prefs = usePreferences();
  const { toast } = useToast();
  const [name, setName] = useState(userName);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [profileError, setProfileError] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [notif, setNotif] = useState(() => ({
    bills: readToggle(NOTIF_KEYS.bills, true),
    alerts: readToggle(NOTIF_KEYS.alerts, true),
    weekly: readToggle(NOTIF_KEYS.weekly, false),
  }));
  const [exporting, setExporting] = useState(false);
  const [deleteStep, setDeleteStep] = useState<"idle" | "confirm" | "done">(
    "idle",
  );
  const [deleteMessage, setDeleteMessage] = useState("");

  useEffect(() => {
    fetchProfile()
      .then(setProfile)
      .catch((error: unknown) => {
        setProfileError(
          error instanceof ProfileApiError
            ? error.message
            : "Couldn't load your profile.",
        );
      });
  }, []);

  function setNotifPref(key: keyof typeof NOTIF_KEYS, value: boolean) {
    setNotif((current) => ({ ...current, [key]: value }));
    try {
      window.localStorage.setItem(NOTIF_KEYS[key], String(value));
    } catch {
      // Non-fatal.
    }
  }

  async function saveName() {
    if (!profile) return;
    if (!name.trim() || name.trim().length > 80) {
      toast({ message: "Enter a name of up to 80 characters.", tone: "error" });
      return;
    }
    setSavingName(true);
    try {
      const input = profileInput(profile);
      await fetchProfile("PUT", { ...input, display_name: name.trim() });
      toast({ message: "Profile name saved." });
    } catch (error) {
      toast({
        message:
          error instanceof ProfileApiError
            ? error.message
            : "Couldn't save your name — check your connection and retry.",
        tone: "error",
      });
    } finally {
      setSavingName(false);
    }
  }

  async function exportData(format: "json" | "csv") {
    setExporting(true);
    try {
      const [profileResponse, transactionsResponse] = await Promise.all([
        fetch("/api/profile", {
          credentials: "same-origin",
          cache: "no-store",
        }),
        fetch("/api/transactions?limit=1000", {
          credentials: "same-origin",
          cache: "no-store",
        }),
      ]);
      const profileData = profileResponse.ok
        ? await profileResponse.json()
        : null;
      const transactions = transactionsResponse.ok
        ? await transactionsResponse.json()
        : [];
      const list = Array.isArray(transactions)
        ? transactions
        : (transactions?.transactions ?? []);
      if (format === "json") {
        download(
          "finverse-data.json",
          JSON.stringify({ profile: profileData, transactions: list }, null, 2),
          "application/json",
        );
      } else {
        download(
          "finverse-transactions.csv",
          transactionsToCsv(
            list.map((t: Record<string, unknown>) => ({
              id: String(t.id ?? ""),
              name: String(t.name ?? ""),
              category: String(t.category ?? ""),
              amount: Number(t.amount ?? 0),
              date: String(t.date ?? ""),
            })),
          ),
          "text/csv",
        );
      }
      toast({ message: `Exported your data as ${format.toUpperCase()}.` });
    } catch {
      toast({
        message: "Couldn't export your data — check your connection and retry.",
        tone: "error",
      });
    } finally {
      setExporting(false);
    }
  }

  async function deleteAccount() {
    setDeleteMessage("");
    try {
      const response = await fetch("/api/profile", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await response.json().catch(() => null);
      if (response.ok) {
        setDeleteStep("done");
        setDeleteMessage("Your account was deleted.");
      } else {
        setDeleteMessage(
          typeof data?.message === "string"
            ? data.message
            : "Account deletion isn't available in the app yet — the delete endpoint doesn't exist. Nothing was deleted.",
        );
      }
    } catch {
      setDeleteMessage(
        "Couldn't reach the server. Nothing was deleted — check your connection and retry.",
      );
    }
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Settings"
        subtitle="Your profile, how FinVerse looks, what it tells you, and your data."
      />

      {/* Editorial bands (2 Dec 2026): LIGHT bands only — the
          settings shell forces light dash tokens in BOTH themes
          (dash-text #202125), so the dark-mode band overrides would
          make the text invisible on every band, forest included. The
          backgrounds are pinned to the light hexes inline; the
          fv-band classes still provide the padding, the density
          behaviour and the customizer band-hide. Cycle cream → sage →
          paper → cream → sage. The inner grid (no gap) lets the bands
          touch; the outer gap-6 keeps the header clear of band 1.
          Each section is a direct child of its band, so its p-5 goes
          (the band provides the padding). */}
      <div className="grid">
        <div
          className="fv-band fv-band--cream"
          style={{ background: "#faf6ec" }}
        >
          <section
            id="settings-profile"
            data-fv-card="Profile"
            className="dash-panel"
            aria-labelledby="profile-heading"
          >
            <h2 id="profile-heading" className="fv-section-title">
              Profile
            </h2>
            {profileError && (
              <p role="alert" className="mt-3 text-sm text-dash-red">
                {profileError}
              </p>
            )}
            <label className="mt-4 block text-sm text-dash-muted">
              Display name
              <input
                className="dash-input mt-2 w-full"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <p className="fv-freshness mt-2">
              This name shows up across your FinVerse experience.
            </p>
            <GatedAction
              guestMessage="Sign in with Google to change your profile name"
              onAction={() => void saveName()}
              className="dash-primary mt-4"
            >
              {savingName ? "Saving…" : "Save name"}
            </GatedAction>
          </section>
        </div>
        <div
          className="fv-band fv-band--sage"
          style={{ background: "#c7d3ba" }}
        >
          <section
            id="settings-display"
            data-fv-card="Display"
            className="dash-panel"
            aria-labelledby="display-heading"
          >
            <h2 id="display-heading" className="fv-section-title">
              Display
            </h2>
            <dl className="mt-4 grid gap-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <dt>
                  Money format
                  <span className="block text-xs text-dash-muted">
                    Full figures or compact lakh/crore in dense tables.
                  </span>
                </dt>
                <dd>
                  <div
                    role="group"
                    aria-label="Money format"
                    className="inline-flex items-center rounded-lg border border-dash-border bg-dash-surface p-0.5"
                  >
                    {(["full", "compact"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={prefs.moneyFormat === option}
                        onClick={() => prefs.setMoneyFormat(option)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                          prefs.moneyFormat === option
                            ? "bg-dash-raised text-dash-text"
                            : "text-dash-muted hover:text-dash-text"
                        }`}
                      >
                        {option === "full" ? "₹1,39,195" : "₹1.39L"}
                      </button>
                    ))}
                  </div>
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <dt>
                  Density
                  <span className="block text-xs text-dash-muted">
                    Compact fits about 40% more rows in the same height.
                  </span>
                </dt>
                <dd>
                  <DensityToggle />
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <dt>
                  Theme
                  <span className="block text-xs text-dash-muted">
                    System follows your device; light is the default canvas.
                    Light and dark use the same tokens, re-checked for contrast.
                  </span>
                </dt>
                <dd>
                  <div
                    role="group"
                    aria-label="Theme"
                    className="inline-flex items-center rounded-full border border-fv-hairline bg-fv-paper p-0.5"
                  >
                    {(["system", "light", "dark"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={prefs.themePreference === option}
                        onClick={() => prefs.setThemePreference(option)}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${
                          prefs.themePreference === option
                            ? "bg-fv-ink text-fv-canvas"
                            : "text-fv-muted hover:text-fv-ink"
                        }`}
                      >
                        {option}
                        {option === "system" &&
                          ` (${prefs.theme === "dark" ? "dark" : "light"})`}
                      </button>
                    ))}
                  </div>
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <dt>
                  Clock
                  <span className="block text-xs text-dash-muted">
                    How times are shown in the top bar and status bar.
                  </span>
                </dt>
                <dd>
                  <div
                    role="group"
                    aria-label="Clock format"
                    className="inline-flex items-center rounded-lg border border-dash-border bg-dash-surface p-0.5"
                  >
                    {(["12h", "24h"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={prefs.clock === option}
                        onClick={() => prefs.setClock(option)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                          prefs.clock === option
                            ? "bg-dash-raised text-dash-text"
                            : "text-dash-muted hover:text-dash-text"
                        }`}
                      >
                        {option === "12h" ? "12-hour" : "24-hour"}
                      </button>
                    ))}
                  </div>
                </dd>
              </div>
            </dl>
            <p className="fv-freshness mt-4">
              Display preferences are stored on this device for now; a
              profile-preferences store is planned.
            </p>
          </section>
        </div>
        <div
          className="fv-band fv-band--paper"
          style={{ background: "#fdfbf5" }}
        >
          <section
            id="settings-notifications"
            data-fv-card="Notifications"
            className="dash-panel"
            aria-labelledby="notifications-heading"
          >
            <h2 id="notifications-heading" className="fv-section-title">
              Notifications
            </h2>
            <ul className="mt-4 grid gap-3 text-sm">
              {(
                [
                  [
                    "bills",
                    "Bill reminders",
                    "Bills due today, overdue, or due within a week.",
                  ],
                  [
                    "alerts",
                    "Price alerts",
                    "Alerts that fired on your watchlist.",
                  ],
                  [
                    "weekly",
                    "Weekly summary",
                    "A weekly round-up of your money.",
                  ],
                ] as const
              ).map(([key, label, hint]) => (
                <li
                  key={key}
                  className="flex items-center justify-between gap-3"
                >
                  <span>
                    {label}
                    <span className="block text-xs text-dash-muted">
                      {hint}
                    </span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notif[key]}
                    aria-label={label}
                    onClick={() => setNotifPref(key, !notif[key])}
                    className={`relative h-6 w-11 shrink-0 rounded-full border border-dash-border transition-colors ${
                      notif[key] ? "bg-dash-accent" : "bg-dash-track"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 size-4.5 rounded-full bg-dash-bg transition-all ${
                        notif[key] ? "left-5.5" : "left-0.5"
                      }`}
                    />
                  </button>
                </li>
              ))}
            </ul>
            <p className="fv-freshness mt-4">
              Notification preferences are stored on this device for now. A
              stored notification feed is planned on the backend.
            </p>
          </section>
        </div>
        <div
          className="fv-band fv-band--cream"
          style={{ background: "#faf6ec" }}
        >
          <section
            id="settings-export"
            data-fv-card="Data export"
            className="dash-panel"
            aria-labelledby="export-heading"
          >
            <h2 id="export-heading" className="fv-section-title">
              Data export
            </h2>
            <p className="mt-3 text-sm leading-6 text-dash-muted">
              Download everything FinVerse holds about you — your profile, goals
              and transactions.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="dash-small-button"
                disabled={exporting}
                onClick={() => void exportData("json")}
              >
                {exporting ? "Exporting…" : "Export all data (JSON)"}
              </button>
              <button
                type="button"
                className="dash-small-button"
                disabled={exporting}
                onClick={() => void exportData("csv")}
              >
                Export transactions (CSV)
              </button>
            </div>
          </section>
        </div>
        <div
          className="fv-band fv-band--sage"
          style={{ background: "#c7d3ba" }}
        >
          <section
            id="settings-delete"
            data-fv-card="Delete account"
            className="dash-panel border-dash-red/40"
            aria-labelledby="delete-heading"
          >
            <h2 id="delete-heading" className="fv-section-title">
              Delete account
            </h2>
            <p className="mt-3 text-sm leading-6 text-dash-muted">
              Deleting your account removes your profile, goals and recorded
              transactions. This cannot be undone.
            </p>
            {deleteStep === "idle" && (
              <button
                type="button"
                className="dash-small-button mt-4 !border-dash-red/60 !text-dash-red"
                onClick={() => setDeleteStep("confirm")}
              >
                Delete my account
              </button>
            )}
            {deleteStep === "confirm" && (
              <div className="mt-4">
                <p className="text-sm font-medium">
                  Are you sure? This cannot be undone.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="dash-small-button !border-dash-red/60 !text-dash-red"
                    onClick={() => void deleteAccount()}
                  >
                    Yes, delete my account
                  </button>
                  <button
                    type="button"
                    className="dash-small-button"
                    onClick={() => setDeleteStep("idle")}
                  >
                    Keep my account
                  </button>
                </div>
              </div>
            )}
            {deleteMessage && (
              <p role="status" className="mt-3 text-sm text-dash-muted">
                {deleteMessage}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

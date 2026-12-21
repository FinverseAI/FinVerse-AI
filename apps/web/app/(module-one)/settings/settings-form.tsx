"use client";

/**
 * Settings page (revamp item 83): profile, bank account, display prefs
 * (₹ format, density, theme, 12/24h clock), notification prefs, data
 * export, and delete-account. Display and notification preferences
 * persist in localStorage first and sync to the profile (PUT
 * /api/profile/preferences) for signed-in users; guests stay
 * local-only. Export uses the existing data endpoints; delete calls
 * DELETE /api/profile (the backend removes the account and everything
 * it owns, or refuses while the wallet holds money), then signs out.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "../../../auth/client";
import { clearPersonalStorage } from "../../../lib/personal-storage";
import { usePreferences, DensityToggle } from "../../../lib/density";
import { useToast } from "../../../lib/toast";
import {
  fetchProfile,
  maskAccountNumber,
  profileInput,
  ProfileApiError,
  type ProfileResponse,
} from "../../../lib/profile";
import { NOTIF_KEYS, readNotificationPrefs } from "../../../lib/notifications";
import { schedulePreferencesPush } from "../../../lib/preferences-sync";
import { transactionsToCsv } from "../../../lib/export-csv";
import { PageHeader } from "../../../components/states";
import { GatedAction } from "../../../components/guest";
import { BillingSection } from "./billing-section";
import { SecuritySection } from "./security-section";
import { ActivitySection } from "./activity-section";

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function SettingsForm({
  userName,
  mockPaymentsEnabled = false,
}: {
  userName: string;
  mockPaymentsEnabled?: boolean;
}) {
  const router = useRouter();
  const prefs = usePreferences();
  const { toast } = useToast();
  const [name, setName] = useState(userName);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [profileError, setProfileError] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [notif, setNotif] = useState(() => readNotificationPrefs());
  // Item 8 — bank-account fields (identification only; no bank
  // connection). The account-number input is never prefilled: the
  // stored number shows masked, and a blank input keeps it.
  const [bankName, setBankName] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");
  const [bankUpi, setBankUpi] = useState("");
  const [bankMasked, setBankMasked] = useState<string | null>(null);
  const [bankSaving, setBankSaving] = useState(false);
  const [bankErrors, setBankErrors] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState(false);
  const [deleteStep, setDeleteStep] = useState<"idle" | "confirm" | "done">(
    "idle",
  );
  const [deleteMessage, setDeleteMessage] = useState("");

  useEffect(() => {
    fetchProfile()
      .then((loaded) => {
        setProfile(loaded);
        setBankName(loaded.profile?.bank_name ?? "");
        setBankIfsc(loaded.profile?.ifsc ?? "");
        setBankUpi(loaded.profile?.upi_id ?? "");
        setBankMasked(loaded.profile?.masked_account_number ?? null);
      })
      .catch((error: unknown) => {
        setProfileError(
          error instanceof ProfileApiError
            ? error.message
            : "Couldn't load your profile.",
        );
      });
  }, []);

  // Item 13 — the toggles write the shared keys (the single source of
  // truth the notification centres read) and sync to the server, so
  // the /api/notifications feed honours them too.
  function setNotifPref(key: keyof typeof NOTIF_KEYS, value: boolean) {
    const next = { ...notif, [key]: value };
    setNotif(next);
    try {
      window.localStorage.setItem(NOTIF_KEYS[key], String(value));
    } catch {
      // Non-fatal.
    }
    schedulePreferencesPush(
      {
        density: prefs.density,
        themePreference: prefs.themePreference,
        moneyFormat: prefs.moneyFormat,
        clock: prefs.clock,
      },
      next,
    );
  }

  // Item 8 — save the bank-account fields through the profile save
  // path. A blank account number keeps the stored one; the server
  // derives the masked display from the last 4 digits.
  async function saveBank() {
    if (!profile) return;
    setBankSaving(true);
    setBankErrors({});
    try {
      const input = profileInput(profile);
      const updated = await fetchProfile("PUT", {
        ...input,
        bank_name: bankName.trim(),
        account_number: bankAccount.trim()
          ? bankAccount.trim()
          : (input.account_number ?? ""),
        ifsc: bankIfsc.trim(),
        upi_id: bankUpi.trim(),
      });
      setProfile(updated);
      setBankAccount("");
      setBankMasked(updated.profile?.masked_account_number ?? null);
      toast({ message: "Bank details saved." });
    } catch (error) {
      if (error instanceof ProfileApiError && error.fields) {
        setBankErrors(error.fields);
      }
      toast({
        message:
          error instanceof ProfileApiError
            ? error.message
            : "Couldn't save your bank details — check your connection and retry.",
        tone: "error",
      });
    } finally {
      setBankSaving(false);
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
    // Honest export: the profile and transactions are the core of the
    // file, so if either fails the whole export fails and nothing is
    // downloaded. Bills, holdings and the wallet are added when they
    // load; any that don't are named in the file and in the toast,
    // never silently left out.
    const get = (path: string) =>
      fetch(path, { credentials: "same-origin", cache: "no-store" });
    try {
      // Week 3 (20 Dec 2026): the JSON export is the API's complete
      // "download my data" document (every table, secrets left out). The
      // guest demo has no account to export, so it keeps the older
      // client-built file of the sample data below.
      if (format === "json") {
        const full = await get("/api/account/export");
        if (full.ok) {
          download(
            "finverse-my-data.json",
            JSON.stringify(await full.json(), null, 2),
            "application/json",
          );
          toast({
            message: "Downloaded everything FinVerse stores about you.",
          });
          return;
        }
        if (full.status !== 403) throw new Error(String(full.status));
      }
      const [profileResponse, transactionsResponse] = await Promise.all([
        get("/api/profile"),
        get("/api/transactions"),
      ]);
      if (!profileResponse.ok || !transactionsResponse.ok) {
        throw new Error("core export data unavailable");
      }
      const profileData = await profileResponse.json();
      const transactions = await transactionsResponse.json();
      const list: Record<string, unknown>[] = Array.isArray(transactions)
        ? transactions
        : (transactions?.transactions ?? []);
      const extras = {
        bills: "/api/bills",
        holdings: "/api/holdings",
        wallet: "/api/payments/wallet",
      } as const;
      const extraData: Record<string, unknown> = {};
      const notIncluded: string[] = [];
      await Promise.all(
        Object.entries(extras).map(async ([key, path]) => {
          try {
            const response = await get(path);
            if (!response.ok) throw new Error(String(response.status));
            extraData[key] = await response.json();
          } catch {
            notIncluded.push(key);
          }
        }),
      );
      if (format === "json") {
        download(
          "finverse-data.json",
          JSON.stringify(
            {
              exported_at: new Date().toISOString(),
              profile: profileData,
              transactions: list,
              ...extraData,
              not_included: notIncluded,
            },
            null,
            2,
          ),
          "application/json",
        );
      } else {
        download(
          "finverse-transactions.csv",
          transactionsToCsv(
            list.map((t) => ({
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
      const count = `${list.length} transaction${list.length === 1 ? "" : "s"}`;
      toast(
        format === "json" && notIncluded.length > 0
          ? {
              message: `Exported your profile and ${count}. Not included (couldn't load): ${notIncluded.join(", ")}.`,
              tone: "error",
            }
          : { message: `Exported ${count} as ${format.toUpperCase()}.` },
      );
    } catch {
      toast({
        message:
          "Couldn't export your data — nothing was downloaded. Check your connection and retry.",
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
        setDeleteMessage("Your account was deleted. Signing you out…");
        // The session rows were deleted with the account; sign out to
        // clear the browser's cookie, then leave the app.
        clearPersonalStorage();
        await authClient.signOut().catch(() => undefined);
        router.replace("/");
        router.refresh();
      } else {
        setDeleteMessage(
          typeof data?.message === "string"
            ? data.message
            : "Your account couldn't be deleted. Nothing was deleted — try again.",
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
          behaviour and the customizer band-hide. Cycle cream
          (profile+bank) → paper (billing) → sage (display) → paper
          (notifications) → cream (export) → sage (delete). The inner
          grid (no gap) lets the bands touch; the outer gap-6 keeps
          the header clear of band 1.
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
              guestMessage="Create an account or sign in to change your profile name"
              onAction={() => void saveName()}
              className="dash-primary mt-4"
            >
              {savingName ? "Saving…" : "Save name"}
            </GatedAction>
          </section>
          {/* Item 8 — bank account (identification only): the bank
              name, account number, IFSC and UPI ID. No bank connection,
              no validation against any bank, no money movement. The
              stored account number is shown masked; the edit box is
              blank unless you type a new number. */}
          <section
            id="settings-bank"
            data-fv-card="Bank account"
            className="dash-panel mt-6"
            aria-labelledby="bank-heading"
          >
            <h2 id="bank-heading" className="fv-section-title">
              Bank account
            </h2>
            <p className="fv-freshness mt-2">
              For identification only — FinVerse never connects to your bank or
              moves money.
            </p>
            {bankMasked && (
              <p className="mt-3 text-sm">
                Saved account: <span className="font-mono">{bankMasked}</span>
              </p>
            )}
            <label className="mt-4 block text-sm text-dash-muted">
              Bank name
              <input
                className="dash-input mt-2 w-full"
                autoComplete="organization"
                maxLength={100}
                value={bankName}
                onChange={(event) => setBankName(event.target.value)}
                placeholder="e.g. State Bank of India"
              />
            </label>
            {bankErrors.bank_name && (
              <p role="alert" className="mt-2 text-sm text-dash-red">
                {bankErrors.bank_name}
              </p>
            )}
            <label className="mt-4 block text-sm text-dash-muted">
              Account number
              <input
                className="dash-input mt-2 w-full font-mono"
                autoComplete="off"
                inputMode="numeric"
                maxLength={34}
                value={bankAccount}
                onChange={(event) => setBankAccount(event.target.value)}
                placeholder={
                  bankMasked
                    ? `${bankMasked} — enter a new number to change it`
                    : "Enter your account number"
                }
              />
            </label>
            {bankAccount.trim() && maskAccountNumber(bankAccount) && (
              <p className="fv-freshness mt-2">
                Will be saved as {maskAccountNumber(bankAccount)}.
              </p>
            )}
            {bankErrors.account_number && (
              <p role="alert" className="mt-2 text-sm text-dash-red">
                {bankErrors.account_number}
              </p>
            )}
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm text-dash-muted">
                  IFSC
                  <input
                    className="dash-input mt-2 w-full font-mono"
                    autoComplete="off"
                    maxLength={11}
                    value={bankIfsc}
                    onChange={(event) =>
                      setBankIfsc(event.target.value.toUpperCase())
                    }
                    placeholder="e.g. SBIN0001234"
                  />
                </label>
                {bankErrors.ifsc && (
                  <p role="alert" className="mt-2 text-sm text-dash-red">
                    {bankErrors.ifsc}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm text-dash-muted">
                  UPI ID
                  <input
                    className="dash-input mt-2 w-full"
                    autoComplete="off"
                    maxLength={100}
                    value={bankUpi}
                    onChange={(event) => setBankUpi(event.target.value)}
                    placeholder="e.g. name@okhdfcbank"
                  />
                </label>
                {bankErrors.upi_id && (
                  <p role="alert" className="mt-2 text-sm text-dash-red">
                    {bankErrors.upi_id}
                  </p>
                )}
              </div>
            </div>
            <GatedAction
              guestMessage="Create an account or sign in to save bank details"
              onAction={() => void saveBank()}
              className="dash-primary mt-4"
            >
              {bankSaving ? "Saving…" : "Save bank details"}
            </GatedAction>
          </section>
        </div>
        {/* Cashfree Phases B/C/E — wallet, Pro subscription, billing
            history, refunds, reimbursements. Its own paper band: the
            cycle runs cream (profile+bank) → paper (billing) → sage
            (display) → paper (notifications) → cream (export) → sage
            (delete), so no two adjacent bands share a colour. */}
        <div
          className="fv-band fv-band--paper"
          style={{ background: "#fdfbf5" }}
        >
          <section
            id="settings-billing"
            data-fv-card="Billing"
            className="dash-panel"
            aria-labelledby="billing-heading"
          >
            <BillingSection mockPaymentsEnabled={mockPaymentsEnabled} />
          </section>
        </div>
        {/* Week 2 (20 Dec 2026): email confirmation, password, devices and
            two-step sign-in. Cream sits between billing (paper) and
            display (sage), so no two adjacent bands share a colour. */}
        <div
          className="fv-band fv-band--cream"
          style={{ background: "#faf6ec" }}
        >
          <section
            id="settings-security"
            data-fv-card="Security"
            className="dash-panel"
            aria-labelledby="security-heading"
          >
            <SecuritySection />
          </section>
        </div>
        {/* Week 7: account activity log (audit_events). */}
        <div
          className="fv-band fv-band--paper"
          style={{ background: "#fdfbf5" }}
        >
          <section
            id="settings-activity"
            data-fv-card="Account activity"
            className="dash-panel"
            aria-labelledby="activity-heading"
          >
            <ActivitySection />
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
              Display preferences are saved to your profile and sync across your
              devices; this device keeps a copy for offline use. Guests keep
              them on this device only.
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
                    "A weekly round-up of your money in the notification centre.",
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
              These switches control the in-app notification centre: bills off
              hides bill reminders, alerts off hides fired price alerts, and
              weekly on shows this week&apos;s summary there. They sync to your
              profile when you&apos;re signed in. FinVerse sends no email
              reminders.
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
              Your data
            </h2>
            <p className="mt-3 text-sm leading-6 text-dash-muted">
              Download everything FinVerse stores about you: your profile, money
              records, goals, AI conversations, saved facts and consent history.
              Passwords and sign-in secrets are left out. How we use your data
              is in the{" "}
              <Link href="/legal/privacy" className="underline">
                privacy notice
              </Link>
              .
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

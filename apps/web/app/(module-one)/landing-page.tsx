import Link from "next/link";
import { Icon } from "./dashboard/ui";
import LandingPreview, { type LandingPreviewData } from "./landing-preview";
import HeroMorph from "./landing-hero";
import HeroMoney from "./landing-hero-money";
import Reveal from "./landing-reveal";
import DoodlePattern from "./landing-doodle";
import LandingTour from "./landing-tour";
import LandingManifesto from "./landing-manifesto";
import VaultToy from "./landing-vault";
import LandingThemeToggle from "./landing-theme-toggle";
import { AiChatFabButton } from "../../components/global-ai-chat";
import { HeroStats, ProofStrip } from "./proof-strip";
import {
  guestAuthPreview,
  guestBills,
  guestPortfolioSummary,
  guestProfileResponse,
  guestTourScreener,
  guestTransactions,
} from "../../lib/guest";
import { formatMonthYear, todayIso } from "../../lib/proof-stats";
import {
  MarketToday,
  TickerTape,
  FooterStatus,
} from "../../components/landing-market";
import styles from "./landing.module.css";

/**
 * Phase 2 — Forest & Volt landing (plan v1.0 §5): pinned scroll-morph
 * hero, scroll-snapped feature tour with looping demos, alternating
 * forest / off-white product panels with CSS/SVG toy visuals, the
 * restyled proof strip (derivations untouched), word-by-word
 * manifesto, and a near-black final screen with one action. Every
 * number on the page derives from the guest fixtures or proof-stats.
 */

const honesty = [
  "No bank connection — you enter the figures you want to track.",
  "No real trading — holdings you record are your own records, not orders.",
  "No personalised investment advice — readiness is a deterministic score from your own figures.",
  "Quotes are Yahoo Finance data, delayed 15 minutes.",
  "AI answers carry verified numbers or say so when a figure can't be verified.",
];

function monthKey(date: string): string {
  return date.slice(0, 7);
}

function monthShortLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(Date.UTC(year!, month! - 1, 1, 12)));
}

/** Preview + tour data, computed once from the guest fixtures. */
function previewData(): {
  preview: LandingPreviewData;
  goals: { name: string; saved: number; target: number }[];
  holdings: { symbol: string; value: number; invested: number }[];
  recent: { name: string; amount: number; category: string }[];
  bills: { name: string; amount: number; dueLabel: string; paid: boolean }[];
  screener: ReturnType<typeof guestTourScreener>;
  groceryBreakdown: { name: string; amount: number }[];
  manifesto: {
    netWorth: number | null;
    cash: number;
    invested: number;
    debt: number;
    expenses: { name: string; amount: number; category: string }[];
    spentToday: number;
    goals: { name: string; saved: number; target: number }[];
    goalsSaved: number;
    goalsTarget: number;
  };
} {
  // IST "now": new Date() local parts are UTC on the server and slip
  // a month behind the fixtures between 00:00–05:30 IST (§7 #9).
  const [istYear, istMonth] = todayIso().split("-").map(Number);
  const transactions = guestTransactions();
  const byMonth = new Map<string, { income: number; expenses: number }>();
  for (const tx of transactions) {
    const key = monthKey(tx.date);
    const entry = byMonth.get(key) ?? { income: 0, expenses: 0 };
    if (tx.amount > 0) entry.income += tx.amount;
    else entry.expenses += -tx.amount;
    byMonth.set(key, entry);
  }
  const keys = [...byMonth.keys()].sort().slice(-2);
  const months = keys.map((key) => ({
    month: monthShortLabel(key),
    income: byMonth.get(key)!.income,
    expenses: byMonth.get(key)!.expenses,
  }));
  const currentKey = monthKey(
    `${istYear}-${String(istMonth).padStart(2, "0")}-01`,
  );
  const current = byMonth.get(currentKey) ?? { income: 0, expenses: 0 };
  const grocerySpent = transactions
    .filter(
      (tx) => tx.category === "Groceries" && monthKey(tx.date) === currentKey,
    )
    .reduce((sum, tx) => sum + -tx.amount, 0);
  const profile = guestProfileResponse().profile;
  const groceryBudget =
    ((profile?.budget_split?.groceries ?? 0) / 100) *
    Number(profile?.monthly_income ?? 0);
  const summary = guestPortfolioSummary();
  const holdings = summary.holdings.map((holding) => ({
    symbol: holding.symbol,
    qty: holding.quantity,
    value: holding.currentValue ?? holding.investedValue,
    invested: holding.investedValue,
  }));
  const monthLabel = formatMonthYear(istYear!, istMonth! - 1);
  // Fix 11 — tour demos carry real derived content, not filler: the
  // three newest current-month transactions, all six demo bills with
  // due labels against today, the screener shortlist from
  // guestTourScreener(), and the current-month grocery breakdown
  // behind the AI demo's answer.
  const recent = transactions
    .filter((tx) => monthKey(tx.date) === currentKey)
    .slice(0, 3)
    .map((tx) => ({ name: tx.name, amount: tx.amount, category: tx.category }));
  const today = todayIso();
  const dayDiff = (dueDate: string) =>
    Math.round((Date.parse(dueDate) - Date.parse(today)) / 86400000);
  const bills = guestBills().map((bill) => {
    const paid = (bill.paidTotal ?? 0) >= bill.amount;
    const diff = dayDiff(bill.dueDate);
    const dueLabel = paid
      ? "Paid"
      : diff < 0
        ? `${-diff} day${-diff === 1 ? "" : "s"} overdue`
        : diff === 0
          ? "Due today"
          : diff === 1
            ? "Due tomorrow"
            : `Due in ${diff} days`;
    return { name: bill.name, amount: bill.amount, dueLabel, paid };
  });
  const groceryBreakdown = transactions
    .filter(
      (tx) => tx.category === "Groceries" && monthKey(tx.date) === currentKey,
    )
    .map((tx) => ({ name: tx.name, amount: -tx.amount }));
  const goals = guestProfileResponse().goals.map((goal) => ({
    name: goal.name,
    saved: Number(goal.saved_amount),
    target: Number(goal.target_amount),
  }));
  // Fix 13 — the manifesto phone's demo day, built only from the
  // guest fixtures: net worth from guestAuthPreview() (cash +
  // holdings at current value − debt), the two demo-day expenses
  // are real fixture transactions (Café Aaram ₹450, Metro card
  // recharge ₹500 — the closest the fixtures come to chai and a
  // commute), and the goals are the real saved/target pairs. The
  // day total is the sum of those two real amounts (₹950);
  // nothing here is invented.
  const preview = guestAuthPreview();
  const dayExpenses = ["guest-tx-cafe", "guest-tx-metro"].map((id) => {
    const tx = transactions.find((item) => item.id === id)!;
    return { name: tx.name, amount: tx.amount, category: tx.category };
  });
  const goalsSaved = goals.reduce((sum, goal) => sum + goal.saved, 0);
  const goalsTarget = goals.reduce((sum, goal) => sum + goal.target, 0);
  return {
    preview: {
      monthLabel,
      income: current.income,
      expenses: current.expenses,
      months,
      holdings,
      grocery: { spent: grocerySpent, budget: groceryBudget, monthLabel },
    },
    goals,
    holdings: holdings.map(({ symbol, value, invested }) => ({
      symbol,
      value,
      invested,
    })),
    recent,
    bills,
    screener: guestTourScreener(),
    groceryBreakdown,
    manifesto: {
      netWorth: preview.netWorth,
      cash: preview.cash,
      invested: preview.invested,
      debt: Number(profile?.existing_debt_total ?? 0),
      expenses: dayExpenses,
      spentToday: dayExpenses.reduce((sum, tx) => sum + -tx.amount, 0),
      goals,
      goalsSaved,
      goalsTarget,
    },
  };
}

function ShieldToy() {
  return (
    <svg
      viewBox="0 0 320 240"
      className={styles.toy}
      role="img"
      aria-label="A padlock and shield"
    >
      <path
        d="M160 24 248 56v66c0 56-38 92-88 110-50-18-88-54-88-110V56L160 24Z"
        fill="#C7D3BA"
      />
      <path
        d="M160 44 228 70v52c0 44-30 74-68 89-38-15-68-45-68-89V70l68-26Z"
        fill="#F4F6F1"
      />
      <rect x="136" y="116" width="48" height="40" rx="8" fill="#122D28" />
      <path
        d="M144 116v-16a16 16 0 0 1 32 0v16"
        fill="none"
        stroke="#122D28"
        strokeWidth="8"
      />
      <circle cx="160" cy="134" r="5" fill="#D5FC65" />
    </svg>
  );
}

function CashToy() {
  return (
    <svg
      viewBox="0 0 320 240"
      className={styles.toy}
      role="img"
      aria-label="Stacks of cash"
    >
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${48 + i * 72} ${150 - i * 34})`}>
          <rect
            x="0"
            y="0"
            width="76"
            height="26"
            rx="4"
            fill="#C7D3BA"
            stroke="#122D28"
            strokeWidth="2"
          />
          <rect
            x="0"
            y="-12"
            width="76"
            height="26"
            rx="4"
            fill="#F4F6F1"
            stroke="#122D28"
            strokeWidth="2"
          />
          <rect
            x="0"
            y="-24"
            width="76"
            height="26"
            rx="4"
            fill="#D5FC65"
            stroke="#122D28"
            strokeWidth="2"
          />
          <text x="38" y="-6" textAnchor="middle" className={styles.toyNote}>
            ₹
          </text>
        </g>
      ))}
    </svg>
  );
}

const panels = [
  {
    id: "goals-panel",
    tone: "forest" as const,
    eyebrow: "GOALS / YOUR OWN VAULT",
    sentence: "Every goal is its own vault — money set aside stays set aside.",
    toy: <VaultToy />,
  },
  {
    id: "security-panel",
    tone: "paper" as const,
    eyebrow: "SECURITY / LOCKED BY DESIGN",
    sentence:
      "No bank connection, no trading, nothing leaves your device unless you ask it to.",
    toy: <ShieldToy />,
  },
  {
    id: "payouts-panel",
    tone: "forest" as const,
    eyebrow: "SPENDING / EVERY RUPEE OUT HAS A REASON",
    sentence:
      "Bills, budgets and goals — every rupee out is a rupee you already gave a job.",
    toy: <CashToy />,
  },
];

export default function LandingPage() {
  const {
    preview,
    goals,
    holdings,
    recent,
    bills,
    screener,
    groceryBreakdown,
    manifesto,
  } = previewData();
  return (
    <div className={`landing-page min-h-screen ${styles.home}`}>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={`${styles.container} ${styles.headerInner}`}>
          <Link href="/" aria-label="FinVerse home" className={styles.wordmark}>
            <span className="brand-mark" aria-hidden="true">
              F
            </span>
            FinVerse
          </Link>
          <nav aria-label="Main navigation" className={styles.navigation}>
            <a href="#tour">Tour</a>
            <a href="#proof">Proof</a>
            <a href="#market-today">Market today</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <span className={styles.headerActions}>
            <LandingThemeToggle />
            {/* Fix 7 — the global AI chat's landing trigger: the same
              volt button as the app header, opening the same sidebar. */}
            <AiChatFabButton />
            <Link href="/auth/login" className={styles.login}>
              Log in <Icon name="right" />
            </Link>
          </span>
        </div>
      </header>
      <TickerTape />
      <main id="main-content">
        <section className={styles.hero} aria-labelledby="hero-heading">
          <DoodlePattern tone="canvas" />
          <div className={`${styles.container} ${styles.heroContainer}`}>
            <p className={`fv-motion-reveal ${styles.eyebrow}`}>
              FINVERSE / PERSONAL FINANCE + STOCKS
            </p>
            {/* Fix 10 — Awwwards "Text Morphing" (Big Title
              Interaction): the headline rises word by word out of
              masks, 50ms apart. The volt phrase is one inner span,
              so its highlight bar rises with the word instead of
              sitting empty above it. Whitespace between the
              inline-block masks is explicit {" "} — JSX drops the
              line breaks. */}
            <h1 id="hero-heading">
              <span className={styles.heroWord}>
                <span
                  className={styles.heroWordInner}
                  style={{ "--fv-word-i": 0 } as React.CSSProperties}
                >
                  Every
                </span>
              </span>{" "}
              <span className={styles.heroWord}>
                <span
                  className={styles.heroWordInner}
                  style={{ "--fv-word-i": 1 } as React.CSSProperties}
                >
                  rupee
                </span>
              </span>{" "}
              <span className={styles.heroWord}>
                <span
                  className={`${styles.heroWordInner} ${styles.heroVoltInner}`}
                  style={{ "--fv-word-i": 2 } as React.CSSProperties}
                >
                  has a job
                </span>
              </span>{" "}
              <span className={styles.heroWord}>
                <span
                  className={styles.heroWordInner}
                  style={{ "--fv-word-i": 3 } as React.CSSProperties}
                >
                  in
                </span>
              </span>{" "}
              <span className={styles.heroWord}>
                <span
                  className={styles.heroWordInner}
                  style={{ "--fv-word-i": 4 } as React.CSSProperties}
                >
                  one
                </span>
              </span>{" "}
              <span className={styles.heroWord}>
                <span
                  className={styles.heroWordInner}
                  style={{ "--fv-word-i": 5 } as React.CSSProperties}
                >
                  place.
                </span>
              </span>
            </h1>
            <p
              className={`fv-motion-reveal ${styles.heroSub}`}
              style={{ "--fv-delay": "50ms" } as React.CSSProperties}
            >
              Budget in rupees, research Indian stocks, and ask FinVerse AI
              what&rsquo;s behind the numbers — with the figures to prove it.
            </p>
            <div
              className={`fv-motion-reveal ${styles.heroActions}`}
              style={{ "--fv-delay": "120ms" } as React.CSSProperties}
            >
              <Link href="/auth/login" className={styles.heroPrimary}>
                Try the demo <Icon name="right" />
              </Link>
              <Link href="/auth/sign-up" className={styles.textLink}>
                Create an account
              </Link>
            </div>
            <p
              className={`fv-motion-reveal ${styles.heroNote}`}
              style={{ "--fv-delay": "190ms" } as React.CSSProperties}
            >
              Free · No bank connection · Your data stays yours. The demo uses
              sample data and saves nothing.
            </p>
            <HeroStats />
            <HeroMoney />
          </div>
        </section>

        <HeroMorph holdings={holdings} />

        <Reveal>
          <section
            className={`${styles.container} ${styles.previewSection}`}
            aria-label="Workspace preview"
          >
            <LandingPreview data={preview} />
          </section>
        </Reveal>

        {/* Fix 11 — tour demos carry real derived content (Fix 11
          owns the slides, demos and composition; Fix 10's entrance
          Reveal stays). */}
        <Reveal>
          <LandingTour
            goals={goals}
            holdings={holdings}
            grocery={preview.grocery}
            recent={recent}
            bills={bills}
            screener={screener}
            groceryBreakdown={groceryBreakdown}
          />
        </Reveal>

        {panels.map((panel) => (
          /* Fix 10 — entrance polish only: the vault visual belongs
             to Fix 12, so only the section's entrance is animated. */
          <Reveal key={panel.id}>
            <section
              id={panel.id}
              className={
                panel.tone === "forest" ? styles.panelForest : styles.panelPaper
              }
              aria-label={panel.eyebrow}
            >
              <DoodlePattern
                tone={panel.tone === "forest" ? "forest" : "canvas"}
              />
              <div className={styles.panelInner}>
                <div>
                  <p className={styles.eyebrow}>{panel.eyebrow}</p>
                  <p className={styles.panelSentence}>{panel.sentence}</p>
                </div>
                {panel.toy}
              </div>
            </section>
          </Reveal>
        ))}

        <Reveal>
          <div className={styles.container}>
            <ProofStrip />
          </div>
        </Reveal>

        <Reveal>
          <section
            id="market-today"
            className={`${styles.container} ${styles.marketSection}`}
            aria-labelledby="market-today-heading"
          >
            <p className={styles.eyebrow}>MARKET / LIVE FROM THE SAME PRICES</p>
            <h2 id="market-today-heading" className={styles.sectionTitle}>
              Market today
            </h2>
            <p className={styles.sectionSub}>
              Live from the same prices the market page uses.
            </p>
            <div className="mt-4">
              <MarketToday />
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section
            id="about"
            className={`${styles.container} ${styles.honesty}`}
            aria-labelledby="honesty-heading"
          >
            <p className={styles.eyebrow}>
              HONESTY / WHAT FINVERSE IS — AND ISN&rsquo;T
            </p>
            <h2 id="honesty-heading" className={styles.sectionTitle}>
              What FinVerse is — and isn&rsquo;t
            </h2>
            <ul className={styles.honestyList}>
              {honesty.map((line) => (
                <li key={line}>
                  <span aria-hidden="true">—</span>
                  {line}
                </li>
              ))}
            </ul>
            <p id="disclaimer" className={styles.finePrint}>
              Disclaimer: FinVerse is a personal finance tracker and research
              tool, not a broker, bank or investment adviser. Market data is
              delayed and for information only. Investment in securities is
              subject to market risk — read all related documents carefully
              before investing.
            </p>
            <p id="how-readiness" className={styles.finePrint}>
              How readiness works: your investment readiness score is computed
              from your own figures — emergency fund, debt, monthly surplus,
              concentration and volatility — with a fixed formula, the same
              every time.
            </p>
            <p id="how-quotes" className={styles.finePrint}>
              How quotes work: prices come from Yahoo Finance, cached and marked
              with their fetch time. They are delayed by about 15 minutes and
              are never shown without a timestamp.
            </p>
          </section>
        </Reveal>

        <Reveal>
          <section
            id="pricing"
            className={`${styles.container} ${styles.pricing}`}
            aria-labelledby="pricing-heading"
          >
            <p className={styles.eyebrow}>PRICING / FREE, REALLY</p>
            <h2 id="pricing-heading" className={styles.sectionTitle}>
              Pricing
            </h2>
            <p className={styles.sectionSub}>
              FinVerse is free. Budgets, bills, goals, market research,
              watchlists, alerts and FinVerse AI cost nothing. There is no paid
              plan and no price to invent. A Tax &amp; Compliance module is
              planned for a later phase — it is not built yet and not charged
              for.
            </p>
          </section>
        </Reveal>

        {/* Fix 10 — entrance polish only: the manifesto's layout and
          right side belong to Fix 13. */}
        <Reveal>
          <div className={styles.container}>
            <LandingManifesto day={manifesto} />
          </div>
        </Reveal>

        <Reveal>
          <section className={styles.finale} aria-labelledby="start-heading">
            <DoodlePattern tone="night" />
            <div className={`${styles.container} ${styles.finaleInner}`}>
              <p className={styles.eyebrow}>
                START / NO BANK CONNECTION NEEDED
              </p>
              <h2 id="start-heading">Start with what you know.</h2>
              <p>
                Sign in with Google and add the income and expenses you want to
                track. No bank connection is needed.
              </p>
              <Link href="/dashboard" className={styles.finalePrimary}>
                Open your dashboard <Icon name="right" />
              </Link>
            </div>
          </section>
        </Reveal>
      </main>
      <footer className={styles.footer}>
        <div className={`${styles.container} ${styles.footerGrid}`}>
          <nav aria-label="Product">
            <p className={styles.footerTitle}>Product</p>
            <ul>
              <li>
                <Link href="/dashboard">Money</Link>
              </li>
              <li>
                <Link href="/market">Markets</Link>
              </li>
              <li>
                <Link href="/dashboard#insights">FinVerse AI</Link>
              </li>
              <li>
                <Link href="/readiness">Readiness</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Company">
            <p className={styles.footerTitle}>Company</p>
            <ul>
              <li>
                <Link href="#about">About</Link>
              </li>
              <li>
                <Link href="/auth/sign-up">Create an account</Link>
              </li>
              <li>
                <Link href="/auth/login">Try the demo</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Learn">
            <p className={styles.footerTitle}>Learn</p>
            <ul>
              <li>
                <Link href="#how-readiness">How readiness works</Link>
              </li>
              <li>
                <Link href="#how-quotes">How quotes work</Link>
              </li>
              <li>
                <Link href="#market-today">Market today</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Legal">
            <p className={styles.footerTitle}>Legal</p>
            <ul>
              <li>
                <Link href="#disclaimer">Disclaimer</Link>
              </li>
              <li>
                <Link href="#about">What FinVerse is — and isn&rsquo;t</Link>
              </li>
              <li>
                <Link href="#pricing">Pricing</Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className={styles.trustStrip}>
          <div className={styles.container}>
            <p>
              FinVerse is not a SEBI-registered investment adviser and does not
              offer investment advice. Mutual fund investments are subject to
              market risks, read all scheme related documents carefully.
            </p>
            <p>
              Data: Yahoo Finance · NSE · BSE · SEBI, 15-min delayed.{" "}
              <FooterStatus />
            </p>
          </div>
        </div>
        <div className={`${styles.container} ${styles.footerBottom}`}>
          <p>
            <Link href="/">FinVerse</Link> ·{" "}
            <a href="#main-content">Back to top</a>
          </p>
        </div>
      </footer>
    </div>
  );
}

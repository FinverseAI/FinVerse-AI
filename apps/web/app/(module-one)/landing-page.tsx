import Link from "next/link";
import { Icon } from "./dashboard/ui";
import LandingPreview from "./landing-preview";
import { HeroStats, ProofStrip } from "./proof-strip";
import {
  MarketToday,
  TickerTape,
  FooterStatus,
} from "../../components/landing-market";
import styles from "./landing.module.css";

const workspaces = [
  {
    id: "money",
    label: "Money",
    icon: "wallet",
    title: "Give every rupee a job.",
    description:
      "Set a monthly plan and compare it with what you actually spend. See what’s left after expenses and what’s going toward your goals.",
    tools: [
      "Category budgets and transaction history",
      "Bill reminders and upcoming due dates",
      "Savings targets and contribution tracking",
    ],
    href: "/dashboard",
    action: "Open the dashboard",
  },
  {
    id: "markets",
    label: "Markets",
    icon: "chart",
    title: "Look closer at the market.",
    description:
      "Research Indian stocks alongside your personal finances. Follow prices and company filings, then see how your holdings fit together.",
    tools: [
      "Price charts with SMA, EMA, RSI and MACD",
      "Watchlists, price alerts and a stock screener",
      "Portfolio returns, concentration and allocation",
    ],
    href: "/market",
    action: "Open the market workspace",
  },
  {
    id: "ai",
    label: "FinVerse AI",
    icon: "bulb",
    title: "Ask why. See the numbers.",
    description:
      "Ask what drove a change in your spending, what a stock’s news says, or which factors affect your investment readiness. See the figures and sources behind the explanation.",
    tools: [
      "Questions about your budget and recorded activity",
      "Stock and news explanations with supporting evidence",
      "Investment readiness based on cash flow and portfolio risk",
    ],
    href: "/dashboard#insights",
    action: "Open FinVerse AI",
  },
] as const;

const honesty = [
  "No bank connection — you enter the figures you want to track.",
  "No real trading — holdings you record are your own records, not orders.",
  "No personalised investment advice — readiness is a deterministic score from your own figures.",
  "Quotes are Yahoo Finance data, delayed 15 minutes.",
  "AI answers carry verified numbers or say so when a figure can't be verified.",
];

export default function LandingPage() {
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
            {workspaces.map(({ id, label }) => (
              <a key={id} href={`#${id}`}>
                {label}
              </a>
            ))}
            <a href="#market-today">Market today</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <Link href="/auth/login" className={styles.login}>
            Log in <Icon name="right" />
          </Link>
        </div>
      </header>
      <TickerTape />
      <main id="main-content" className={styles.container}>
        <section className={styles.hero} aria-labelledby="hero-heading">
          <div className={styles.heroCopy}>
            <h1 id="hero-heading">
              Your money.
              <span>Made clear.</span>
            </h1>
            <p>
              Budget in rupees, research Indian stocks, and ask FinVerse AI
              what’s behind the numbers.
            </p>
            <div className={styles.heroActions}>
              <Link href="/auth/login" className="dash-primary">
                Try the demo <Icon name="right" />
              </Link>
              <Link href="/auth/sign-up" className={styles.textLink}>
                Create an account
              </Link>
            </div>
            <p className="mt-3 text-xs leading-5 text-dash-muted">
              Free · No bank connection · Your data stays yours. The demo uses
              sample data and saves nothing.
            </p>
            <HeroStats />
          </div>
          <LandingPreview />
        </section>

        <section
          id="about"
          className="dash-panel my-10 p-5"
          aria-labelledby="honesty-heading"
        >
          <h2 id="honesty-heading" className="fv-section-title">
            What FinVerse is — and isn’t
          </h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-dash-muted md:grid-cols-2">
            {honesty.map((line) => (
              <li key={line} className="flex gap-2">
                <span aria-hidden="true" className="text-dash-accent">
                  —
                </span>
                {line}
              </li>
            ))}
          </ul>
          <p id="disclaimer" className="mt-4 text-xs leading-5 text-dash-muted">
            Disclaimer: FinVerse is a personal finance tracker and research
            tool, not a broker, bank or investment adviser. Market data is
            delayed and for information only. Investment in securities is
            subject to market risk — read all related documents carefully before
            investing.
          </p>
          <p
            id="how-readiness"
            className="mt-3 text-xs leading-5 text-dash-muted"
          >
            How readiness works: your investment readiness score is computed
            from your own figures — emergency fund, debt, monthly surplus,
            concentration and volatility — with a fixed formula, the same every
            time.
          </p>
          <p id="how-quotes" className="mt-3 text-xs leading-5 text-dash-muted">
            How quotes work: prices come from Yahoo Finance, cached and marked
            with their fetch time. They are delayed by about 15 minutes and are
            never shown without a timestamp.
          </p>
        </section>

        <div id="workspaces" className={styles.workspaces}>
          {workspaces.map(
            ({ id, label, icon, title, description, tools, href, action }) => (
              <section
                key={id}
                id={id}
                className={styles.workspace}
                aria-labelledby={`${id}-heading`}
              >
                <p className={styles.workspaceLabel}>
                  <Icon name={icon} />
                  {label}
                </p>
                <div className={styles.workspaceCopy}>
                  <h2 id={`${id}-heading`}>{title}</h2>
                  <p>{description}</p>
                </div>
                <div className={styles.workspaceTools}>
                  <ul>
                    {tools.map((tool) => (
                      <li key={tool}>{tool}</li>
                    ))}
                  </ul>
                  <Link href={href} className={styles.textLink}>
                    {action} <Icon name="right" />
                  </Link>
                </div>
              </section>
            ),
          )}
        </div>

        <ProofStrip />

        <section
          id="market-today"
          className="my-10"
          aria-labelledby="market-today-heading"
        >
          <h2 id="market-today-heading" className="fv-section-title">
            Market today
          </h2>
          <p className="mt-1 text-sm text-dash-muted">
            Live from the same prices the market page uses.
          </p>
          <div className="mt-4">
            <MarketToday />
          </div>
        </section>

        <section
          id="pricing"
          className="dash-panel my-10 p-5"
          aria-labelledby="pricing-heading"
        >
          <h2 id="pricing-heading" className="fv-section-title">
            Pricing
          </h2>
          <p className="mt-3 text-sm leading-6 text-dash-muted">
            FinVerse is free. Budgets, bills, goals, market research,
            watchlists, alerts and FinVerse AI cost nothing. There is no paid
            plan and no price to invent. A Tax &amp; Compliance module is
            planned for a later phase — it is not built yet and not charged for.
          </p>
        </section>

        <section className={styles.start} aria-labelledby="start-heading">
          <div>
            <h2 id="start-heading">Start with what you know.</h2>
            <p>
              Sign in with Google and add the income and expenses you want to
              track. No bank connection is needed.
            </p>
          </div>
          <Link href="/auth/sign-up" className="dash-primary">
            Create an account <Icon name="right" />
          </Link>
        </section>
      </main>
      <footer className={`${styles.container} ${styles.footer}`}>
        <div className="grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <nav aria-label="Product">
            <p className="text-sm font-semibold">Product</p>
            <ul className="mt-3 grid gap-2 text-sm text-dash-muted">
              <li>
                <Link href="/dashboard" className="hover:text-dash-text">
                  Money
                </Link>
              </li>
              <li>
                <Link href="/market" className="hover:text-dash-text">
                  Markets
                </Link>
              </li>
              <li>
                <Link
                  href="/dashboard#insights"
                  className="hover:text-dash-text"
                >
                  FinVerse AI
                </Link>
              </li>
              <li>
                <Link href="/readiness" className="hover:text-dash-text">
                  Readiness
                </Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Company">
            <p className="text-sm font-semibold">Company</p>
            <ul className="mt-3 grid gap-2 text-sm text-dash-muted">
              <li>
                <Link href="#about" className="hover:text-dash-text">
                  About
                </Link>
              </li>
              <li>
                <Link href="/auth/sign-up" className="hover:text-dash-text">
                  Create an account
                </Link>
              </li>
              <li>
                <Link href="/auth/login" className="hover:text-dash-text">
                  Try the demo
                </Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Learn">
            <p className="text-sm font-semibold">Learn</p>
            <ul className="mt-3 grid gap-2 text-sm text-dash-muted">
              <li>
                <Link href="#how-readiness" className="hover:text-dash-text">
                  How readiness works
                </Link>
              </li>
              <li>
                <Link href="#how-quotes" className="hover:text-dash-text">
                  How quotes work
                </Link>
              </li>
              <li>
                <Link href="#market-today" className="hover:text-dash-text">
                  Market today
                </Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Legal">
            <p className="text-sm font-semibold">Legal</p>
            <ul className="mt-3 grid gap-2 text-sm text-dash-muted">
              <li>
                <Link href="#disclaimer" className="hover:text-dash-text">
                  Disclaimer
                </Link>
              </li>
              <li>
                <Link href="#about" className="hover:text-dash-text">
                  What FinVerse is — and isn’t
                </Link>
              </li>
              <li>
                <Link href="#pricing" className="hover:text-dash-text">
                  Pricing
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dash-border py-5 text-xs text-dash-muted">
          <p>
            Data: Yahoo Finance, NSE / BSE. <FooterStatus />
          </p>
          <span>
            <Link href="/">FinVerse</Link> ·{" "}
            <a href="#main-content">Back to top</a>
          </span>
        </div>
      </footer>
    </div>
  );
}

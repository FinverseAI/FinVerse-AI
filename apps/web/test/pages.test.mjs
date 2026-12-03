import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel) => readFileSync(path.join(root, "..", rel), "utf8");

await register("./tsx-loader.mjs", import.meta.url);

// Market pages carry the watchlist rail, which uses the shared toast
// system the root layout provides in the app — wrap those renders here.
const { ToastProvider } = await import("../lib/toast.tsx");

// Fix 7 — the landing header carries the global AI chat FAB, which
// reads its open state from the provider the root layout renders.
const { AiChatProvider } = await import("../components/global-ai-chat.tsx");

// The profile guard is stubbed (see ./stubs/profile-guard.mjs): signed in
// with a completed profile everywhere except the auth destination, where
// it returns null. These tests prove each page passes the guard result to
// the right component; the guard's own redirect behaviour is covered by
// the live probes (unauthenticated pages redirect to /auth/login).
const LandingPageRoute = (await import("../app/(module-one)/page.tsx")).default;
const AuthRoute = (await import("../app/(module-one)/auth/page.tsx")).default;
const LoginRoute = (await import("../app/(module-one)/auth/login/page.tsx"))
  .default;
const SignUpRoute = (await import("../app/(module-one)/auth/sign-up/page.tsx"))
  .default;
const OnboardingPage = (await import("../app/(module-one)/onboarding/page.tsx"))
  .default;
const DashboardPage = (await import("../app/(module-one)/dashboard/page.tsx"))
  .default;
const MarketPage = (await import("../app/(module-two)/market/page.tsx"))
  .default;
const StockPageModule =
  await import("../app/(module-two)/market/stock/[symbol]/page.tsx");
const StockPage = StockPageModule.default;

function render(element) {
  return renderToString(element).replaceAll("<!-- -->", "");
}

test("the landing page renders the hero", async () => {
  const html = render(
    createElement(AiChatProvider, null, await LandingPageRoute()),
  );
  // Fix 10 — the headline rises word by word out of masks, so the
  // words are in separate spans: match the tag-stripped text.
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(text, /Every rupee/);
  assert.match(text, /has a job/);
});

test("the bare /auth route redirects to sign-up", () => {
  assert.throws(
    () => AuthRoute(),
    (error) => {
      assert.equal(error.digest, "NEXT_REDIRECT;replace;/auth/sign-up;307;");
      return true;
    },
  );
});

test("the login page renders the login form with Google enabled", async () => {
  const html = render(await LoginRoute());
  assert.match(html, /Welcome back/);
  assert.match(html, /Continue with Google/);
});

test("the sign-up page renders the sign-up form", async () => {
  const html = render(await SignUpRoute());
  assert.match(html, /Create your account/);
  assert.match(html, /Continue with Google/);
});

test("the onboarding page greets the signed-in user by name", async () => {
  const html = render(await OnboardingPage());
  assert.match(html, /Your money/);
  assert.match(html, /Your first goal/);
  assert.match(html, /Step 1 of 3/);
  assert.match(html, /value="Test User"/);
});

test("the onboarding deck has no scroll-snap (a tall step must scroll to its submit button)", () => {
  // 3 Dec 2026: scroll-snap-type — even proximity — clamped the deck
  // ~20px short of the bottom, so step 3's submit button below the
  // fold could never be reached and the deck felt stuck (proven in an
  // isolated replica of this exact CSS: snap on stops 20px short,
  // snap off reaches the bottom). The deck is a plain scroll
  // container now; rail ticks still scroll it via move().
  const css = readSource("app/globals.css");
  const deck = css.match(/\.onboarding-deck \{[^}]*\}/)?.[0] ?? "";
  assert.doesNotMatch(deck, /scroll-snap-type/);
  assert.doesNotMatch(
    css,
    /\.onboarding-deck-section \{[^}]*scroll-snap-align/,
  );
});

test("the onboarding income input is normal input size, not title size", () => {
  // 3 Dec 2026: the income input carried a one-off class that set it
  // to var(--text-title) (28–32px), so "50,000" rendered ~2x larger
  // than every other field (14px) and the field stood 72px tall
  // against 46px — the render problem in Vivek's screenshot. The
  // class and its rule are gone; the input is a plain dash-input.
  const css = readSource("app/globals.css");
  assert.doesNotMatch(css, /\.onboarding-income-input/);
});

test("the dashboard page renders the dashboard for the signed-in user", async () => {
  const html = render(
    await DashboardPage({ searchParams: Promise.resolve({}) }),
  );
  // Phase 1: light is the default canvas, and the sidebar (whose theme
  // button rendered "Light mode") is replaced by the pill nav.
  assert.match(html, /data-theme="light"/);
  assert.match(html, /data-fv-section="Overview"/);
  for (const section of [
    // Phase 3: the hero is now "Your money" with the net-worth figure.
    "Your money",
    "Recent transactions",
    "Upcoming bills",
    // Restructure (1 Dec 2026): the ReadinessCard and the on-page Ask
    // panel are gone — §03 is the goals strip, §04 is insights.
    "Goals at a glance",
    "Financial insights",
  ]) {
    assert.ok(html.includes(section), `expected the page to show ${section}`);
  }
});

test("the market page renders the market sections", async () => {
  const html = render(createElement(ToastProvider, null, await MarketPage()));
  assert.match(html, /The market at a glance/);
  assert.match(html, /Benchmarks/);
  assert.match(html, /Loading stock prices and technical indicators…/);
});

test("the stock page uppercases the symbol and renders its profile", async () => {
  const html = render(
    createElement(
      ToastProvider,
      null,
      await StockPage({ params: Promise.resolve({ symbol: "reliance" }) }),
    ),
  );
  assert.match(html, /Loading RELIANCE…/);
  assert.match(
    html,
    /Explore RELIANCE: price performance, technical signals, and the stories behind the stock\./,
  );
});

test("the stock page metadata uses the uppercased symbol", async () => {
  const metadata = await StockPageModule.generateMetadata({
    params: Promise.resolve({ symbol: "tcs" }),
  });
  assert.equal(metadata.title, "TCS");
  assert.match(metadata.description, /TCS/);
});

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Accessibility gate: WCAG 2.1 A and AA rules from axe-core. Serious and
 * critical violations fail the build; moderate and minor ones are printed
 * so they stay visible without blocking.
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function scan(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const blocking = result.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  for (const v of result.violations) {
    console.log(
      `[axe] ${label}: ${v.impact} ${v.id} (${v.nodes.length}) ${v.help}`,
    );
  }
  expect(
    blocking.map((v) => ({
      rule: v.id,
      impact: v.impact,
      nodes: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
    })),
    `${label}: serious or critical WCAG violations`,
  ).toEqual([]);
}

const PUBLIC_PAGES = [
  "/",
  "/legal/privacy",
  "/legal/terms",
  "/legal/ai-disclaimer",
  "/legal/refunds",
  "/legal/support",
  "/legal/grievance",
  "/auth/login",
  "/auth/sign-up",
  "/auth/forgot-password",
];

for (const path of PUBLIC_PAGES) {
  test(`public page ${path} has no serious accessibility violations`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const response = await page.goto(path, { waitUntil: "load" });
    expect(response?.status()).toBe(200);
    // Pages poll live data, so "network idle" may never come: wait a
    // bounded moment for hydration and first data instead.
    await page
      .waitForLoadState("networkidle", { timeout: 5_000 })
      .catch(() => undefined);
    await scan(page, path);
    expect(errors, `${path}: uncaught page errors`).toEqual([]);
  });
}

const GUEST_PAGES = ["/dashboard", "/market", "/settings"];

test.describe("guest demo pages", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([
      { name: "finverse-guest", value: "guest-demo", url: baseURL! },
    ]);
  });

  for (const path of GUEST_PAGES) {
    test(`guest ${path} has no serious accessibility violations`, async ({
      page,
    }) => {
      const response = await page.goto(path, { waitUntil: "load" });
      expect(response?.status()).toBe(200);
      // Pages poll live data, so "network idle" may never come: wait a
      // bounded moment for hydration and first data instead.
      await page
        .waitForLoadState("networkidle", { timeout: 5_000 })
        .catch(() => undefined);
      await scan(page, `guest ${path}`);
    });
  }
});

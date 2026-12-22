import { expect, test, type Page } from "@playwright/test";

/**
 * Week 9: reflow (WCAG 2.1 SC 1.4.10) and 200% zoom.
 *
 * 320 CSS px wide is what a 1280 px screen shows at 400% zoom; 640 px is
 * the same screen at 200%. At both widths a page must not scroll
 * sideways. Wide content (tables, charts) may scroll inside its own box,
 * which is allowed: only the page itself is checked. On failure the
 * test names the elements that stick out.
 */
const WIDTHS = [
  { width: 320, label: "320 px (400% zoom)" },
  { width: 640, label: "640 px (200% zoom)" },
];

const PUBLIC_PAGES = ["/", "/legal/privacy", "/auth/login", "/auth/sign-up"];
const GUEST_PAGES = [
  "/dashboard",
  "/transactions",
  "/goals",
  "/bills",
  "/readiness",
  "/market",
  "/settings",
];

async function sidewaysOverflow(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const width = root.clientWidth;
    const overflow = root.scrollWidth - width;
    if (overflow <= 1) return { overflow: 0, culprits: [] as string[] };
    const culprits: string[] = [];
    for (const element of Array.from(document.body.querySelectorAll("*"))) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.right <= width + 1) continue;
      // Skip children of something already listed, and anything inside
      // a box that scrolls or clips on its own.
      let parent = element.parentElement;
      let contained = false;
      while (parent && parent !== document.body) {
        const style = getComputedStyle(parent);
        if (
          /(auto|scroll|hidden|clip)/.test(style.overflowX) ||
          parent.getBoundingClientRect().right > width + 1
        ) {
          contained = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (contained) continue;
      const name =
        element.tagName.toLowerCase() +
        (element.id ? `#${element.id}` : "") +
        (typeof element.className === "string" && element.className
          ? `.${element.className.trim().split(/\s+/).slice(0, 3).join(".")}`
          : "");
      culprits.push(`${name} (right edge ${Math.round(box.right)} px)`);
      if (culprits.length >= 5) break;
    }
    return { overflow, culprits };
  });
}

async function check(page: Page, path: string, width: number, label: string) {
  await page.setViewportSize({ width, height: 800 });
  const response = await page.goto(path, { waitUntil: "load" });
  expect(response?.status()).toBe(200);
  await page
    .waitForLoadState("networkidle", { timeout: 5_000 })
    .catch(() => undefined);
  const result = await sidewaysOverflow(page);
  expect(
    result,
    `${path} at ${label}: the page scrolls sideways by ${result.overflow} px`,
  ).toEqual({ overflow: 0, culprits: [] });
}

for (const { width, label } of WIDTHS) {
  for (const path of PUBLIC_PAGES) {
    test(`${path} reflows at ${label}`, async ({ page }) => {
      await check(page, path, width, label);
    });
  }
}

test.describe("guest demo pages reflow", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([
      { name: "finverse-guest", value: "guest-demo", url: baseURL! },
    ]);
  });

  for (const { width, label } of WIDTHS) {
    for (const path of GUEST_PAGES) {
      test(`guest ${path} reflows at ${label}`, async ({ page }) => {
        await check(page, path, width, label);
      });
    }
  }
});

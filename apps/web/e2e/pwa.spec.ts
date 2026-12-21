import { expect, test } from "@playwright/test";

// Week 6 (21 Dec 2026): installable app and offline page.
test("the app is installable and shows the offline page without a network", async ({
  page,
  context,
}) => {
  const manifest = await page.request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  const body = await manifest.json();
  expect(body).toMatchObject({ name: "FinVerse", display: "standalone" });

  const cspErrors: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text()))
      cspErrors.push(message.text());
  });
  await page.goto("/");
  // Wait until the service worker is installed and controls the page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  expect(cspErrors).toEqual([]);

  await context.setOffline(true);
  await page.goto("/dashboard").catch(() => undefined);
  await expect(
    page.getByRole("heading", { name: "You're offline" }),
  ).toBeVisible();
  await context.setOffline(false);
});

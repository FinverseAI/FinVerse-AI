import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * Week 4 user journeys. The guest journey needs no database; the account
 * journey runs only when E2E_DATABASE=1 (CI starts Postgres and the API).
 */

test("a visitor can open the guest demo from the login page", async ({
  page,
}) => {
  await page.goto("/auth/login");
  await page.getByRole("button", { name: /continue as guest/i }).click();
  await page.waitForURL(/\/dashboard/);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  // Guests never see the consent prompt.
  await expect(page.getByText(/accept and continue/i)).toHaveCount(0);
});

test("sign-up cannot be submitted without the consent checkbox", async ({
  page,
}) => {
  await page.goto("/auth/sign-up");
  await page.getByLabel("Full name").fill("Consent Check");
  await page.getByLabel("Email").fill("consent-check@example.com");
  await page.locator("#auth-password").fill("correct-horse-42");
  await page.getByRole("button", { name: "Create account" }).click();
  // The browser blocks the required checkbox; the page stays put.
  await expect(page).toHaveURL(/\/auth\/sign-up/);
  const consent = page.getByRole("checkbox");
  expect(
    await consent.evaluate((el) => (el as HTMLInputElement).validity.valid),
  ).toBe(false);
});

test.describe("account journey", () => {
  test.skip(
    process.env.E2E_DATABASE !== "1",
    "needs Postgres and the API (CI sets E2E_DATABASE=1)",
  );

  test("sign up, add a transaction, advice is refused, delete the account", async ({
    page,
    baseURL,
  }) => {
    const email = `e2e-${Date.now()}@example.com`;
    const origin = { Origin: baseURL! };

    // 1. Sign up with consent.
    await page.goto("/auth/sign-up");
    await page.getByLabel("Full name").fill("E2E Tester");
    await page.getByLabel("Email").fill(email);
    await page.locator("#auth-password").fill("correct-horse-42");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/(dashboard|onboarding|setup)/, {
      timeout: 30_000,
    });

    // Consent was recorded at sign-up, so no prompt.
    const consent = await page.request.get("/api/consent");
    expect(consent.status()).toBe(200);
    expect((await consent.json()).accepted).toBe(true);

    // A new account is sent to onboarding until it finishes, so finish
    // it with the same minimal answers the backend tests use.
    const goalDate = `${new Date().getFullYear() + 2}-12-31`;
    const onboarded = await page.request.post("/api/onboarding", {
      headers: origin,
      data: {
        employment_type: "salaried",
        monthly_income: "1000",
        fixed_expenses: "300",
        variable_expenses: "200",
        current_savings: "100",
        monthly_savings_target: "100",
        investment_experience: "none",
        risk_tolerance: "low",
        already_investing: false,
        emergency_fund_months: "0",
        goals: [
          {
            name: "Savings",
            target_amount: "100",
            target_date: goalDate,
            priority: "low",
          },
        ],
      },
    });
    expect(onboarded.status(), await onboarded.text()).toBeLessThan(300);

    // 2. Add a transaction and see it on the transactions page. The page
    // opens on the current month in India time, so date it the same way.
    const today = new Date(Date.now() + 5.5 * 3_600_000)
      .toISOString()
      .slice(0, 10);
    const created = await page.request.post("/api/transactions", {
      headers: origin,
      data: {
        name: "E2E chai",
        amount: -40,
        category: "Food & Dining",
        date: today,
      },
    });
    expect(created.status(), await created.text()).toBeLessThan(300);
    await page.goto("/transactions");
    await expect(page.getByText("E2E chai").first()).toBeVisible();

    // 3. Advice requests are refused before any model is called.
    const advice = await page.request.post("/api/ai/chat", {
      headers: origin,
      data: { message: "Should I buy TCS shares now?" },
    });
    expect(advice.status()).toBe(200);
    expect((await advice.json()).refused).toBe(true);

    // Week 5: send beta feedback through the real dialog, and check the
    // open dialog has no serious accessibility problems.
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("button", { name: "Send feedback" }).click();
    const dialog = page.getByRole("dialog", { name: "Send feedback" });
    await expect(dialog).toBeVisible();
    const dialogScan = await new AxeBuilder({ page })
      .include("dialog[open]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    for (const v of dialogScan.violations)
      console.log(`[axe] feedback dialog: ${v.id} (${v.impact})`);
    expect(
      dialogScan.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      ),
    ).toEqual([]);
    await dialog.getByRole("button", { name: "4 · Good" }).click();
    await dialog.getByLabel(/What worked/).fill("E2E feedback note");
    await dialog.getByRole("button", { name: "Send feedback" }).click();
    await expect(
      page.getByText("Thanks, your feedback was sent."),
    ).toBeVisible();

    // Week 6: import a bank CSV through the dialog (debit/credit columns,
    // DD/MM/YYYY dates, as Indian banks export them).
    const ist = (daysAgo: number) =>
      new Date(Date.now() + 5.5 * 3_600_000 - daysAgo * 86_400_000)
        .toISOString()
        .slice(0, 10);
    const dmy = (key: string) => key.split("-").reverse().join("/");
    const csv = [
      "Account Name,TEST",
      "Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance",
      `${dmy(ist(1))},E2E IMPORT GROCERY,"1,250.50",,1000`,
      `${dmy(ist(0))},E2E IMPORT REFUND,,300.00,1300`,
    ].join("\n");
    await page.goto("/transactions");
    await page.getByRole("button", { name: "Import CSV" }).click();
    const importDialog = page.getByRole("dialog", {
      name: "Import from a bank CSV",
    });
    await importDialog.getByLabel("Statement file (.csv)").setInputFiles({
      name: "statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await expect(importDialog.getByText("2 transactions ready")).toBeVisible();
    const importScan = await new AxeBuilder({ page })
      .include("dialog[open]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    for (const v of importScan.violations)
      console.log(`[axe] import dialog: ${v.id} (${v.impact})`);
    expect(
      importScan.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      ),
    ).toEqual([]);
    await importDialog
      .getByRole("button", { name: "Import 2 transactions" })
      .click();
    await expect(
      importDialog.getByText(/Imported 2 transactions/),
    ).toBeVisible();
    await importDialog.getByRole("button", { name: "Done" }).click();
    // The same statement again adds nothing.
    const again = await page.request.post("/api/transactions/import", {
      headers: origin,
      data: {
        rows: [
          { date: ist(1), name: "E2E IMPORT GROCERY", amount: -1250.5 },
          { date: ist(0), name: "E2E IMPORT REFUND", amount: 300 },
        ],
      },
    });
    expect(await again.json()).toMatchObject({ imported: 0, duplicates: 2 });

    // Week 6: a monthly rule started 40 days ago adds its past occurrence.
    const rule = await page.request.post("/api/recurring", {
      headers: origin,
      data: {
        name: "E2E rent",
        amount: -1000,
        category: "Rent",
        frequency: "monthly",
        startDate: ist(40),
      },
    });
    expect(rule.status(), await rule.text()).toBe(201);
    expect((await rule.json()).added).toBeGreaterThanOrEqual(1);
    const listed = await page.request.get("/api/transactions");
    expect(await listed.text()).toContain("E2E rent");

    // 4. Export contains the transaction and feedback, and no password.
    const exported = await page.request.get("/api/account/export");
    expect(exported.status()).toBe(200);
    const exportText = await exported.text();
    expect(exportText).toContain("E2E chai");
    expect(exportText).toContain("E2E feedback note");
    expect(exportText).not.toMatch(/"password"/);

    // Week 7: the activity log shows the sign-up sign-in and the export.
    await page.goto("/settings");
    const activity = page.getByRole("list", {
      name: "Account activity, newest first",
    });
    await expect(activity.getByText("Data exported")).toBeVisible();
    await expect(activity.getByText(/^Signed in/).first()).toBeVisible();
    await expect(activity.getByText("Account created")).toBeVisible();

    // 5. Delete the account from Settings.
    await page.getByRole("button", { name: "Delete my account" }).click();
    await page.getByRole("button", { name: "Yes, delete my account" }).click();
    await expect(page.getByText(/your account was deleted/i)).toBeVisible();
  });
});

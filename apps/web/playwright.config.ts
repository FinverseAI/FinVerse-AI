import { defineConfig, devices } from "@playwright/test";

/**
 * Week 4: browser journeys and accessibility checks.
 *
 * Runs against the production build (`next build` first). CI sets
 * E2E_DATABASE=1, starts the API too, and runs the journeys that need a
 * real database (sign-up, transactions, delete account). Without it only
 * the database-free checks run: public pages, legal pages, guest demo.
 *
 * Locally, PW_CHANNEL=chrome uses the installed Chrome instead of
 * downloading Playwright's Chromium.
 */
const PORT = Number(process.env.E2E_PORT ?? 3000);
const baseURL = `http://localhost:${PORT}`;
const withDatabase = process.env.E2E_DATABASE === "1";

const webEnv = {
  PORT: String(PORT),
  GUEST_LOGIN_ENABLED: "true",
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL ?? baseURL,
  BETTER_AUTH_SECRET:
    process.env.BETTER_AUTH_SECRET ?? "e2e-local-secret-000000000000000000",
  BACKEND_URL: process.env.BACKEND_URL ?? "http://localhost:3001",
  DATABASE_URL:
    process.env.DATABASE_URL ?? "postgresql://ci:ci@localhost:5432/finverse",
};

export default defineConfig({
  testDir: "./e2e",
  // Outside apps/web: Tailwind scans the app folder, and stray result
  // files there break `next build`.
  outputDir: "../../e2e-results",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL,
    // The landing page is heavy on motion; tests and axe read the
    // settled page, the same one reduced-motion users get.
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: [
    ...(withDatabase
      ? [
          {
            command: "node dist/main",
            cwd: "../backend",
            url: "http://localhost:3001/api/health",
            timeout: 120_000,
            reuseExistingServer: !process.env.CI,
            env: { ...process.env, PORT: "3001" } as Record<string, string>,
          },
        ]
      : []),
    {
      command: `node ../../node_modules/next/dist/bin/next start -p ${PORT}`,
      url: `${baseURL}/api/health/live`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      env: { ...process.env, ...webEnv } as Record<string, string>,
    },
  ],
});

import { defineConfig } from "@playwright/test";

/**
 * Browser tests for the complete application (frontend/e2e).
 *
 * They drive the real running stack: the Next.js app, the NestJS API and its
 * PostgreSQL database. Start them first (README "Running the application"),
 * then run `npm run test:browser`.
 *
 * Data: every record the tests create is tagged (see e2e/fixtures.ts) and is
 * removed before and after the run by `npm run test:browser:cleanup` in the
 * backend. Existing data is never modified.
 *
 * Browser: the installed Microsoft Edge by default (no download needed). Set
 * E2E_BROWSER_CHANNEL=chrome, or to "" for Playwright's own headless Chromium
 * (after `npx playwright install chromium`), as CI does.
 */
const channel = process.env.E2E_BROWSER_CHANNEL ?? "msedge";
const ci = Boolean(process.env.CI);
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: ci ? [["list"], ["github"]] : [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  outputDir: "test-results",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: channel || undefined,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});

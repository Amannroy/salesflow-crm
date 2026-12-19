import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

/** Markers recognised by backend/prisma/cleanup-browser-e2e.ts. */
export const EMAIL_DOMAIN = "e2e-browser.test";
export const NAME_PREFIX = "[e2e-browser]";

export const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/api";
export const SCREENSHOT_DIR = path.resolve(__dirname, "../../docs/screenshots");
const BACKEND_DIR = path.resolve(__dirname, "../../backend");

/** Reads KEY=value lines; only used to pick the demo passwords. */
function readBackendEnv(): Record<string, string> {
  const file = path.join(BACKEND_DIR, ".env");
  if (!existsSync(file)) return {};
  const values: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return values;
}

/**
 * Demo account passwords come from E2E_*_PASSWORD, or else from the same
 * SEED_*_PASSWORD values the seed used (backend/.env). They are never logged.
 */
function password(e2eKey: string, seedKey: string): string {
  const value = process.env[e2eKey] ?? readBackendEnv()[seedKey];
  if (!value) throw new Error(`Set ${e2eKey} (or ${seedKey} in backend/.env) to run the browser tests.`);
  return value;
}

export const ACCOUNTS = {
  admin: { email: "admin@salesflow.demo", name: "Demo Admin", password: () => password("E2E_ADMIN_PASSWORD", "SEED_ADMIN_PASSWORD") },
  rep1: { email: "rep1@salesflow.demo", name: "Demo Sales Rep 1", password: () => password("E2E_REP1_PASSWORD", "SEED_REP1_PASSWORD") },
  rep2: { email: "rep2@salesflow.demo", name: "Demo Sales Rep 2", password: () => password("E2E_REP2_PASSWORD", "SEED_REP2_PASSWORD") },
};
export type AccountName = keyof typeof ACCOUNTS;

export function cleanupTestData() {
  execSync("npm run test:browser:cleanup --silent", { cwd: BACKEND_DIR, stdio: "inherit" });
}

/** Problems collected from a page: uncaught errors, console errors, 5xx responses. */
export interface PageProblems {
  errors: string[];
}

export function watchProblems(page: Page): PageProblems {
  const problems: PageProblems = { errors: [] };
  page.on("pageerror", (error) => problems.errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    // Expected 4xx responses (wrong password, a forbidden record) are logged
    // by the browser as "Failed to load resource"; those are asserted on
    // explicitly in the tests instead.
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      problems.errors.push(`console: ${message.text()}`);
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 500) problems.errors.push(`HTTP ${response.status()} ${response.url()}`);
  });
  return problems;
}

/** A fresh browser context (separate storage, like a different browser) signed in through the UI. */
export async function signIn(browser: Browser, account: AccountName, viewport?: { width: number; height: number }) {
  const context: BrowserContext = await browser.newContext(viewport ? { viewport } : {});
  const page = await context.newPage();
  const problems = watchProblems(page);
  await page.goto("/login");
  await page.getByLabel("Email").fill(ACCOUNTS[account].email);
  await page.getByLabel("Password").fill(ACCOUNTS[account].password());
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("button", { name: `Account menu for ${ACCOUNTS[account].name}` })).toBeVisible();
  return { context, page, problems };
}

/** The page must not scroll horizontally. */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "horizontal overflow in pixels").toBeLessThanOrEqual(0);
}

/** YYYY-MM-DDTHH:mm in local time, `days` from now, for datetime-local inputs. */
export function localDateTime(days: number, hour = 10): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:00`;
}

import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  EMAIL_DOMAIN,
  NAME_PREFIX,
  SCREENSHOT_DIR,
  expectNoHorizontalOverflow,
  localDateTime,
  signIn,
  watchProblems,
  type PageProblems,
} from "./fixtures";

/**
 * End-to-end journey across two (then three) independent browser sessions:
 * an admin and sales reps working on the same records at the same time.
 * The tests run in order and share the records they create.
 */
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
const lead = {
  name: `Priya Sharma ${run}`,
  email: `priya.${run}@${EMAIL_DOMAIN}`,
  phone: "+91 98765 43210",
  company: `Northwind ${run}`,
  source: "Website",
};
const dealName = `${NAME_PREFIX} Northwind licence ${run}`;
const overdueTask = `${NAME_PREFIX} Send proposal ${run}`;
const upcomingTask = `${NAME_PREFIX} Follow-up call ${run}`;

type Session = { context: BrowserContext; page: Page; problems: PageProblems };
let admin: Session;
let rep1: Session;
let leadId = "";
let dealId = "";
let leadsBefore = 0;
// Rep 1's dashboard before the journey, so checks work with existing data.
const before = { pipeline: 0, overdue: 0, won: 0 };
const DEAL_VALUE = 125000.5;

// Screenshots leave out transient toasts and the Next.js dev-mode indicator.
const SHOT_STYLE = "[data-sonner-toaster], nextjs-portal { display: none !important; }";
const shot = (page: Page, name: string, fullPage = false) =>
  page.screenshot({
    path: path.join(SCREENSHOT_DIR, `${name}.png`),
    fullPage,
    caret: "initial",
    style: SHOT_STYLE,
  });

const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });

async function statValue(page: Page, testId: string): Promise<string> {
  return (await page.getByTestId(`${testId}-value`).innerText()).trim();
}

/** A displayed amount such as "₹1,25,000.50" as a number. */
async function statAmount(page: Page, testId: string): Promise<number> {
  return Number((await statValue(page, testId)).replace(/[^0-9.]/g, ""));
}

/** Waits until a dashboard amount equals `expected` (to the paisa). */
async function expectAmount(page: Page, testId: string, expected: number) {
  await expect
    .poll(async () => Math.round((await statAmount(page, testId)) * 100))
    .toBe(Math.round(expected * 100));
}

/** GET from the API inside the page, with that tab's own session token. */
function apiGet<T>(page: Page, path: string): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ api, path }) => {
      const raw = sessionStorage.getItem("salesflow.session");
      const token = raw ? (JSON.parse(raw) as { token: string }).token : "";
      const response = await fetch(api + path, { headers: { Authorization: `Bearer ${token}` } });
      return { status: response.status, body: await response.json() };
    },
    { api: process.env.E2E_API_URL ?? "http://localhost:4000/api", path },
  );
}

async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

test.afterAll(async () => {
  await admin?.context.close();
  await rep1?.context.close();
});

test("1. sign-in validates input and rejects wrong credentials", async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await shot(page, "01-login");

  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();

  await page.getByLabel("Email").fill("rep1@salesflow.demo");
  await page.getByLabel("Password").fill("definitely-not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password." })).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  expect(problems.errors).toEqual([]);
});

test("2. protected routes redirect to sign-in", async ({ page }) => {
  await page.goto("/deals");
  await expect(page).toHaveURL(/\/login\?next=%2Fdeals/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});

test("3. registration validates input and creates a sales rep account", async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto("/register");
  await page.getByLabel("Full name").fill("A");
  await page.getByLabel("Work email").fill("not-an-email");
  await page.getByLabel(/^Password/).fill("short");
  await page.getByLabel("Confirm password").fill("different");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter your name (2–100 characters).")).toBeVisible();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
  await expect(page.getByText("Passwords do not match.")).toBeVisible();

  const password = `pw-${run}-${Math.random().toString(36).slice(2)}`;
  await page.getByLabel("Full name").fill(`New Rep ${run}`);
  await page.getByLabel("Work email").fill(`new.rep.${run}@${EMAIL_DOMAIN}`);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("Your records only").first()).toBeVisible();
  await expect(page.getByText("Sales rep", { exact: true })).toBeVisible();
  await expect(page.getByTestId("stat-total-leads-value")).toHaveText("0");
  expect(problems.errors).toEqual([]);
});

test("4. admin and sales rep 1 sign in as separate sessions", async ({ browser }) => {
  rep1 = await signIn(browser, "rep1");
  admin = await signIn(browser, "admin");
  await expect(admin.page.getByText("Organization-wide records").first()).toBeVisible();
  await expect(rep1.page.getByText("Your records only").first()).toBeVisible();
  // The socket connection is up before anything is assigned.
  await expect(rep1.page.getByText("Live", { exact: true })).toBeVisible();
  leadsBefore = Number(await statValue(rep1.page, "stat-total-leads"));
  before.pipeline = await statAmount(rep1.page, "stat-pipeline-value");
  before.overdue = Number(await statValue(rep1.page, "stat-tasks-overdue"));
  before.won = await statAmount(rep1.page, "stat-won-value");
});

test("5. admin creates a lead for rep 1 (with validation and duplicate errors)", async () => {
  const page = admin.page;
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Leads" }).click();
  await expect(page.getByRole("heading", { name: "Leads", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "New lead" }).click();
  const form = dialog(page, "New lead");
  await form.getByLabel("Contact name").fill(lead.name);
  await form.getByLabel("Email").fill("not-an-email");
  await form.getByLabel("Phone").fill(lead.phone);
  await form.getByLabel("Company").fill(lead.company);
  await form.getByLabel("Source").fill(lead.source);
  await form.getByRole("button", { name: "Create lead" }).click();
  await expect(form.getByText("Enter a valid email address.")).toBeVisible();

  await form.getByLabel("Email").fill(lead.email);
  await form.getByLabel("Assigned sales rep").selectOption({ label: "Demo Sales Rep 1" });
  await form.getByRole("button", { name: "Create lead" }).click();
  await expect(form).toBeHidden();
  await expectToast(page, `Lead "${lead.name}" created`);
  const row = page.getByRole("row").filter({ hasText: lead.name });
  await expect(row).toContainText("Demo Sales Rep 1");

  // The same email again is rejected by the API (409) and explained in the form.
  await page.getByRole("button", { name: "New lead" }).click();
  await form.getByLabel("Contact name").fill(`Duplicate ${run}`);
  await form.getByLabel("Email").fill(lead.email.toUpperCase());
  await form.getByLabel("Phone").fill(lead.phone);
  await form.getByLabel("Company").fill(lead.company);
  await form.getByLabel("Source").fill(lead.source);
  await form.getByRole("button", { name: "Create lead" }).click();
  await expect(form.getByRole("alert")).toContainText("A lead with this email already exists");
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toBeHidden();
});

test("6. rep 1 is notified in real time and the dashboard updates without a reload", async () => {
  const page = rep1.page;
  await expectToast(page, "New lead assigned to you");
  await expect(page.getByTestId("unread-count")).toHaveText(/^[1-9]/);
  await expect(page.getByTestId("stat-total-leads-value")).toHaveText(String(leadsBefore + 1));
});

test("7. rep 1 sees the assigned lead, qualifies it and converts it into a deal", async () => {
  const page = rep1.page;
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Leads" }).click();
  await expect(page.getByRole("combobox", { name: "Assigned to" })).toHaveCount(0); // admin-only filter
  await page.getByRole("searchbox", { name: "Search leads" }).fill(run);
  const row = page.getByRole("row").filter({ hasText: lead.name });
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: /Delete/ })).toHaveCount(0); // admin-only action
  await row.getByRole("button", { name: `View ${lead.name}` }).click();

  const detail = dialog(page, "Lead details");
  await expect(detail.getByRole("heading", { name: lead.name })).toBeVisible();
  await expect(detail.getByLabel("Assigned sales rep")).toHaveCount(0); // reps cannot reassign
  await detail.getByLabel("Status").selectOption("QUALIFIED");
  await expectToast(page, "Lead updated");
  await expect(detail.getByRole("button", { name: "Convert to deal" })).toBeVisible();
  const found = await apiGet<{ data: { id: string; email: string }[] }>(page, `/leads?search=${run}`);
  leadId = found.body.data.find((item) => item.email === lead.email)?.id ?? "";
  expect(leadId).not.toBe("");

  await detail.getByRole("button", { name: "Convert to deal" }).click();
  const convert = dialog(page, "Convert lead to deal");
  await convert.getByLabel("Deal name").fill(dealName);
  await convert.getByLabel("Value").fill("125000.5x");
  await convert.getByRole("button", { name: "Convert to deal" }).click();
  await expect(convert.getByText("Enter an amount of 0 or more with at most 2 decimals.")).toBeVisible();
  await convert.getByLabel("Value").fill("125000.50");
  await convert.getByLabel("Expected closing date").fill("2027-03-31");
  await convert.getByRole("button", { name: "Convert to deal" }).click();

  await expect(page).toHaveURL(/\/deals\?open=/);
  dealId = new URL(page.url()).searchParams.get("open") ?? "";
  const deal = dialog(page, "Deal details");
  await expect(deal.getByRole("heading", { name: dealName })).toBeVisible();
  await expect(deal.getByTestId("deal-value")).toHaveText(/1,25,000\.50/);
  await expect(deal.getByText(lead.name)).toBeVisible();
});

test("8. stage changes are recorded in the history and notify the owner in real time", async () => {
  const page = rep1.page;
  const deal = dialog(page, "Deal details");
  await deal.getByLabel("Pipeline stage").selectOption("PROPOSAL");
  await expectToast(page, `"${dealName}" moved to Proposal`);
  const history = deal.getByTestId("stage-history");
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history).toContainText("Prospecting");
  await expect(history).toContainText("Proposal");
  await expect(history).toContainText("Demo Sales Rep 1");

  // The admin moves the same deal; rep 1 (the owner) is told immediately.
  await admin.page.goto(`/deals?open=${dealId}`);
  const adminDeal = dialog(admin.page, "Deal details");
  await adminDeal.getByLabel("Pipeline stage").selectOption("NEGOTIATION");
  await expectToast(admin.page, "moved to Negotiation");
  await expectToast(page, "Deal stage changed");
  await expect(history.getByRole("listitem")).toHaveCount(2);
  await expect(history.getByRole("listitem").first()).toContainText("Demo Admin");
  await shot(page, "05-deal-detail-stage-history");
});

test("9. rep 1 creates linked tasks and updates their status; completed tasks are never overdue", async () => {
  const page = rep1.page;
  const deal = dialog(page, "Deal details");
  await deal.getByRole("button", { name: "Add task" }).click();
  const form = dialog(page, "New task");
  await expect(form.getByText(dealName)).toBeVisible();
  await form.getByLabel("Title").fill(overdueTask);
  await form.getByLabel("Due").fill(localDateTime(-1));
  await form.getByLabel("Priority").selectOption("HIGH");
  await form.getByRole("button", { name: "Create task" }).click();
  await expect(form).toBeHidden();
  await expect(deal.getByRole("listitem").filter({ hasText: overdueTask })).toContainText("Overdue");
  await deal.getByRole("button", { name: "Close dialog" }).click();

  // A second task, linked by searching for the deal in the task form.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Tasks" }).click();
  await page.getByRole("button", { name: "New task" }).click();
  const create = dialog(page, "New task");
  await create.getByRole("button", { name: "Create task" }).click();
  await expect(create.getByText("Title is required.")).toBeVisible();
  await expect(create.getByText("Choose the lead this task is for.")).toBeVisible();
  await create.getByLabel("Title").fill(upcomingTask);
  await create.getByLabel("Record type").selectOption("deal");
  await create.getByRole("searchbox", { name: "Search deals" }).fill(run);
  await create.getByRole("combobox", { name: "Deal" }).selectOption({ label: dealName });
  await create.getByLabel("Due").fill(localDateTime(3));
  await create.getByRole("button", { name: "Create task" }).click();
  await expect(create).toBeHidden();

  await page.getByRole("searchbox", { name: "Search tasks" }).fill(run);
  const overdueRow = page.getByRole("row").filter({ hasText: overdueTask });
  const upcomingRow = page.getByRole("row").filter({ hasText: upcomingTask });
  await expect(overdueRow).toContainText("Overdue");
  await expect(upcomingRow).not.toContainText("Overdue");

  await page.getByRole("button", { name: "Overdue", exact: true }).click();
  await expect(overdueRow).toBeVisible();
  await expect(upcomingRow).toHaveCount(0);
  await page.getByRole("button", { name: "Upcoming", exact: true }).click();
  await expect(upcomingRow).toBeVisible();
  await expect(overdueRow).toHaveCount(0);

  await page.getByRole("button", { name: "All tasks", exact: true }).click();
  await overdueRow.getByLabel(`Status of ${overdueTask}`).selectOption("COMPLETED");
  await expectToast(page, `"${overdueTask}" is now completed`);
  await expect(overdueRow).not.toContainText("Overdue");
  await upcomingRow.getByLabel(`Status of ${upcomingTask}`).selectOption("IN_PROGRESS");
  await expectToast(page, `"${upcomingTask}" is now in progress`);
  await page.getByRole("button", { name: "Overdue", exact: true }).click();
  await expect(page.getByText("No tasks match this view")).toBeVisible();
  await page.getByRole("button", { name: "All tasks", exact: true }).click();
  await expect(overdueRow).toBeVisible();
  await shot(page, "07-tasks");
});

test("10. dashboard metrics reflect the new records", async () => {
  const page = rep1.page;
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByTestId("stat-total-leads-value")).toHaveText(String(leadsBefore + 1));
  await expect(page.getByTestId("stat-active-deals-value")).toHaveText(/^[1-9]/);
  await expectAmount(page, "stat-pipeline-value", before.pipeline + DEAL_VALUE);
  await expect(page.getByTestId("stat-tasks-completed-value")).toHaveText(/^[1-9]/);
  // The journey's overdue task was completed, so it must not count.
  await expect(page.getByTestId("stat-tasks-overdue-value")).toHaveText(String(before.overdue));
  await shot(page, "10-dashboard-sales-rep");
});

test("11. admin views organization-wide data and gets clear deletion conflicts", async () => {
  const page = admin.page;
  await page.goto("/deals");
  await page.getByRole("button", { name: "Pipeline" }).click();
  await expect(page.getByRole("region", { name: "Negotiation deals" })).toContainText(dealName);
  await shot(page, "06-deals-pipeline");

  // A converted lead and a deal with history cannot be deleted (409).
  await page.goto("/leads");
  await page.getByRole("searchbox", { name: "Search leads" }).fill(run);
  const row = page.getByRole("row").filter({ hasText: lead.name });
  await expect(row).toContainText("Converted");
  await row.getByRole("button", { name: `Delete ${lead.name}` }).click();
  const confirm = dialog(page, "Delete lead?");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(confirm.getByRole("alert")).toContainText("Lead has a linked deal or tasks and cannot be deleted");
  await confirm.getByRole("button", { name: "Cancel" }).click();

  await page.goto("/deals");
  await page.getByRole("searchbox", { name: "Search deals" }).fill(run);
  await page.getByRole("button", { name: `Delete ${dealName}` }).click();
  const confirmDeal = dialog(page, "Delete deal?");
  await confirmDeal.getByRole("button", { name: "Delete" }).click();
  await expect(confirmDeal.getByRole("alert")).toContainText("Deal has stage history or tasks and cannot be deleted");
  await confirmDeal.getByRole("button", { name: "Cancel" }).click();

  // A lead without history can be deleted.
  await page.goto("/leads");
  await page.getByRole("button", { name: "New lead" }).click();
  const form = dialog(page, "New lead");
  const throwaway = `Throwaway ${run}`;
  await form.getByLabel("Contact name").fill(throwaway);
  await form.getByLabel("Email").fill(`throwaway.${run}@${EMAIL_DOMAIN}`);
  await form.getByLabel("Phone").fill(lead.phone);
  await form.getByLabel("Company").fill("Throwaway Ltd");
  await form.getByLabel("Source").fill("Event");
  await form.getByRole("button", { name: "Create lead" }).click();
  await expect(form).toBeHidden();
  // Regression: delete straight after typing, while the debounced search
  // request is still in flight. Its pre-delete result must not stay on screen
  // (invalidateCrm cancels in-flight queries before refetching).
  await page.getByRole("searchbox", { name: "Search leads" }).fill(throwaway);
  await page.getByRole("button", { name: `Delete ${throwaway}` }).click();
  await dialog(page, "Delete lead?").getByRole("button", { name: "Delete" }).click();
  await expectToast(page, `Lead "${throwaway}" deleted`);
  await expect(page.getByText("No leads match your filters")).toBeVisible();

  await page.getByRole("searchbox", { name: "Search leads" }).fill(run);
  await expect(page.getByRole("row").filter({ hasText: lead.name })).toBeVisible();
  await shot(page, "03-leads-admin");
  await page.getByRole("button", { name: `View ${lead.name}` }).click();
  await expect(dialog(page, "Lead details").getByText("This lead was converted into a deal.")).toBeVisible();
  await shot(page, "04-lead-detail-admin");
  await dialog(page, "Lead details").getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByText("Organization-wide metrics")).toBeVisible();
  await shot(page, "02-dashboard-admin");
});

test("12. rep 2 cannot see or open rep 1's records", async ({ browser }) => {
  const rep2 = await signIn(browser, "rep2");
  const page = rep2.page;

  await page.goto("/leads");
  await page.getByRole("searchbox", { name: "Search leads" }).fill(run);
  await expect(page.getByText("No leads match your filters")).toBeVisible();
  await page.goto(`/leads?open=${leadId}`);
  await expect(dialog(page, "Lead details").getByRole("alert")).toContainText("Lead not found");

  await page.goto(`/deals?open=${dealId}`);
  await expect(dialog(page, "Deal details").getByRole("alert")).toContainText("Deal not found");
  await dialog(page, "Deal details").getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("searchbox", { name: "Search deals" }).fill(run);
  await expect(page.getByText("No deals match your filters")).toBeVisible();

  await page.goto("/tasks");
  await page.getByRole("searchbox", { name: "Search tasks" }).fill(run);
  await expect(page.getByText("No tasks match this view")).toBeVisible();

  // The API itself refuses the record, not just the UI.
  expect((await apiGet(page, `/leads/${leadId}`)).status).toBe(404);
  expect((await apiGet(page, `/deals/${dealId}`)).status).toBe(404);
  expect((await apiGet(page, `/deals/${dealId}/stage-history`)).status).toBe(404);

  await page.goto("/notifications");
  await expect(page.getByText(lead.name)).toHaveCount(0);
  expect(rep2.problems.errors).toEqual([]);
  await rep2.context.close();
});

test("13. notifications persist across reloads and missed ones are fetched after reconnecting", async () => {
  const page = rep1.page;

  // Leave the app (closing the socket), let the admin win the deal, come back.
  await page.goto("about:blank");
  await admin.page.goto(`/deals?open=${dealId}`);
  await dialog(admin.page, "Deal details").getByLabel("Pipeline stage").selectOption("WON");
  await expectToast(admin.page, "moved to Won");

  await page.goto("/notifications");
  await expect(page.getByRole("heading", { name: "Notifications", level: 1 })).toBeVisible(); // session restored
  const list = page.getByTestId("notification-list");
  await expect(list).toContainText(`Deal "${dealName}" moved from Negotiation to Won.`);
  await expect(list).toContainText(`Deal "${dealName}" moved from Proposal to Negotiation.`);
  await expect(list).toContainText(`Lead "${lead.name}" was assigned to you.`);

  await page.reload();
  await expect(list).toContainText(`Lead "${lead.name}" was assigned to you.`);
  await page.getByRole("button", { name: /^Unread/ }).click();
  await expect(list).toContainText("moved from Negotiation to Won");
  await shot(page, "09-notifications-page");

  await page.getByRole("button", { name: /^Notifications/ }).click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await expect(panel).toContainText("Deal stage changed");
  await shot(page, "08-notification-panel");
  await panel.getByRole("button", { name: "Mark all as read" }).click();
  await expect(page.getByTestId("unread-count")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByText("No unread notifications")).toBeVisible();

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByTestId("stat-won-deals-value")).toHaveText(/^[1-9]/);
  await expectAmount(page, "stat-won-value", before.won + DEAL_VALUE);
});

test("14. the layout works on a phone without horizontal scrolling", async () => {
  const page = rep1.page;
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/dashboard", "/leads", "/deals", "/tasks", "/notifications", "/profile"]) {
    await page.goto(route);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    if (route === "/dashboard") await shot(page, "11-mobile-dashboard", true);
    if (route === "/tasks") await shot(page, "13-mobile-tasks", true);
  }
  await page.getByRole("button", { name: "Open navigation" }).click();
  const nav = page.getByRole("dialog", { name: "Navigation" });
  await expect(nav.getByRole("link", { name: "Deals" })).toBeVisible();
  await shot(page, "12-mobile-navigation");
  await nav.getByRole("link", { name: "Leads" }).click();
  await expect(page).toHaveURL(/\/leads$/);
  await expect(nav).toBeHidden();
  await expectNoHorizontalOverflow(page);
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("15. sign-out ends the session and protects every page again", async () => {
  const page = rep1.page;
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Account menu for Demo Sales Rep 1" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login\?.*reason=logout/);
  await expect(page.getByText("You have signed out.")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("salesflow.session"))).toBeNull();

  await page.goto("/tasks");
  await expect(page).toHaveURL(/\/login\?next=%2Ftasks/);
});

test("16. no browser errors or failed API requests during the journey", () => {
  expect(admin.problems.errors).toEqual([]);
  expect(rep1.problems.errors).toEqual([]);
});

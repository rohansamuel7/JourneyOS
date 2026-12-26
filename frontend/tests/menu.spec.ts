import { expect, type APIRequestContext, type Page as BrowserPage } from "@playwright/test";
import { menuCounts } from "../lib/attention";
import type { JourneyRecord, Page, WorkOrderRecord } from "../lib/records";
import { test } from "./today-page";

const api = "http://127.0.0.1:8000/api/v1";
const caseList = /\/api\/v1\/journeys\?/, orderList = /\/api\/v1\/work-orders\?/;
type Counts = Record<"Today" | "Leasing" | "Maintenance", number | null>;

const menu = (page: BrowserPage) => page.getByRole("navigation", { name: "Main navigation" });
/** What the menu shows. `null` is a count that has to be left out. */
async function expectCounts(page: BrowserPage, counts: Counts) {
  for (const [name, count] of Object.entries(counts)) {
    const link = menu(page).getByRole("link", { name, exact: true });
    await expect(link.locator(".nav-count")).toHaveText(count === null ? [] : [String(count)]);
    await expect(link).toHaveAccessibleDescription(count === null ? "" : count === 1 ? "1 case needs you" : `${count} cases need you`);
  }
}
/** The same numbers worked out from the saved records, without the code under test. */
async function savedCounts(request: APIRequestContext): Promise<Counts> {
  const read = async (path: string) => (await (await request.get(`${api}/${path}?limit=100`)).json()).items;
  const cases: JourneyRecord[] = await read("journeys"), orders: WorkOrderRecord[] = await read("work-orders");
  const urgent = orders.filter(({ priority, status, reviewed_at }) => priority === "URGENT" && (status === "OPEN" || status === "IN_PROGRESS" && !reviewed_at)).map((order) => order.journey_id);
  const waiting = cases.filter(({ id, state }) => ["ESCALATED", "AT_RISK", "TRIAGED", "ALTERNATIVE_OFFERED"].includes(state) || urgent.includes(id));
  const leasing = waiting.filter(({ workflow }) => workflow === "LEASING").length;
  return { Today: waiting.length, Leasing: leasing, Maintenance: waiting.length - leasing };
}

/** AI performance has read its own list and can be used. */
async function expectOpen(page: BrowserPage) {
  await expect(page.getByRole("region", { name: "Saved checks", exact: true })).toHaveAttribute("aria-busy", "false");
  await expect(page.getByRole("button", { name: "Run checks", exact: true })).toBeEnabled();
}
/** Keeps the answers to both lists back until the function it returns is called. */
async function holdLists(page: BrowserPage) {
  let release = () => {};
  const released = new Promise<void>((resolve) => { release = resolve; });
  for (const list of [caseList, orderList]) await page.route(list, async (route) => { await released; await route.continue(); });
  return release;
}

test("a menu count is left out when it cannot be known, and says when there may be more", () => {
  const list = <T,>(items: T[], more = false): Page<T> => ({ items, total: more ? 200 : items.length, limit: 100, offset: 0, has_more: more });
  const cases = [["offered", "LEASING", "ALTERNATIVE_OFFERED"], ["at-risk", "LEASING", "AT_RISK"], ["searching", "LEASING", "ACTIVE"], ["escalated", "MAINTENANCE", "ESCALATED"],
    ["repairing", "MAINTENANCE", "IN_PROGRESS"], ["ended", "MAINTENANCE", "CLOSED"]].map(([id, workflow, state]): JourneyRecord =>
    ({ id, workflow, state, property_id: "property", prospect_id: null, resident_id: null, created_at: "2026-12-22T12:00:00Z" }));
  const orders = [["escalated", "OPEN"], ["repairing", "IN_PROGRESS"], ["ended", "CLOSED"]].map(([journey, status]): WorkOrderRecord =>
    ({ id: `order-${journey}`, journey_id: journey, apartment_id: "home", category: "ELECTRICAL", location: "KITCHEN", status, priority: "URGENT" }));
  const exactly = (count: number) => ({ count, more: false }), atLeast = (count: number) => ({ count, more: true });
  expect(menuCounts(list(cases), list(orders))).toEqual({ today: exactly(4), leasing: exactly(2), maintenance: exactly(2) });
  // A review counts for the repair that has started, and not for the one that still has to start.
  expect(menuCounts(list(cases), list(orders.map((order) => ({ ...order, reviewed_at: "2026-12-22T13:00:00Z" }))))).toEqual({ today: exactly(3), leasing: exactly(2), maintenance: exactly(1) });
  expect(menuCounts(undefined, list(orders))).toEqual({});
  expect(menuCounts(list(cases), undefined)).toEqual({ leasing: exactly(2) });
  expect(menuCounts(list(cases, true), list(orders))).toEqual({ today: atLeast(4), leasing: atLeast(2), maintenance: atLeast(2) });
  expect(menuCounts(list(cases), list(orders, true))).toEqual({ today: atLeast(4), leasing: exactly(2), maintenance: atLeast(2) });
  expect(menuCounts(list([]), list([]))).toEqual({ today: exactly(0), leasing: exactly(0), maintenance: exactly(0) });
  expect(menuCounts(list([], true), list([]))).toEqual({});
  // Urgent repairs whose cases are not among those listed still count, as they do on the dashboard.
  expect(menuCounts(list([], true), list(orders))).toEqual({ today: atLeast(2), maintenance: atLeast(2) });
});

test("the menu shows the counts that the saved records give, on every page", async ({ page, request }) => {
  const saved = await savedCounts(request);
  expect(saved.Leasing).toBeGreaterThan(0);
  await page.goto("/evaluations");
  await expectCounts(page, saved);
  for (const name of ["Today", "Customer cases"]) {
    await menu(page).getByRole("link", { name, exact: true }).click();
    await expect(menu(page).getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    await expectCounts(page, saved);
  }
  // Only the menu asks for every case. This page has a list of its own.
  await page.route(/\/api\/v1\/journeys\?limit=100&/, async (route) => {
    const response = await route.fetch(), list = await response.json();
    await route.fulfill({ response, json: { ...list, has_more: true } });
  });
  await page.reload();
  // A zero from an incomplete list says nothing, so it is left out.
  await expect(menu(page).locator(".nav-count")).toHaveText(Object.values(saved).filter(Boolean).map((count) => `${count}+`));
  await expect(menu(page).getByRole("link", { name: "Today", exact: true })).toHaveAccessibleDescription(`${saved.Today} or more cases need you`);
});

test("a failed read hides only the counts it makes uncertain, and the page still opens", async ({ page, request }) => {
  const saved = await savedCounts(request), none: Counts = { Today: null, Leasing: null, Maintenance: null };
  for (const [list, left] of [[orderList, { ...none, Leasing: saved.Leasing }], [caseList, none]] as const) {
    for (const answer of [{ status: 503, body: "Unavailable" }, { json: { items: "unreadable" } }]) {
      await page.route(list, (route) => route.fulfill(answer));
      const failed = page.waitForResponse(list);
      await page.goto("/evaluations");
      await failed;
      await expectOpen(page);
      await expectCounts(page, left);
      await expect(page.locator("aside").getByRole("alert")).toHaveCount(0);
      await page.unroute(list);
      // Counts that were there go too when the next page cannot read them, and come back with the first page that can.
      await menu(page).getByRole("link", { name: "AI activity", exact: true }).click();
      await expectCounts(page, saved);
      await page.route(list, (route) => route.fulfill(answer));
      await menu(page).getByRole("link", { name: "AI performance", exact: true }).click();
      await expectCounts(page, left);
      await page.unroute(list);
    }
  }
});

test("a page does not wait for the counts in its menu", async ({ page, request }) => {
  const release = await holdLists(page);
  await page.goto("/evaluations");
  await expectOpen(page);
  await expectCounts(page, { Today: null, Leasing: null, Maintenance: null });
  release();
  await expectCounts(page, await savedCounts(request));
});

test("every save reads the counts again, also when its answer is lost, and the old numbers go at once", async ({ page, request }) => {
  await page.goto("/maintenance");
  const before = await savedCounts(request);
  await expectCounts(page, before);
  // The report is saved, but its answer is cut off, so nobody knows yet that there is one more case.
  await page.route("**/api/v1/events", async (route) => { await route.fetch(); await route.abort("connectionreset"); }, { times: 1 });
  const release = await holdLists(page), asked = page.waitForRequest(caseList);
  await page.getByLabel(/^Describe it in .+ words$/).fill("The outlet by the stove is sparking.");
  await page.getByRole("button", { name: "Save report and check urgency", exact: true }).click();
  await asked;
  await expect(menu(page).locator(".nav-count")).toHaveCount(0, { timeout: 1000 });
  release();
  const retry = page.getByRole("button", { name: "Retry last action", exact: true });
  await expect(retry).toBeVisible();
  const after = await savedCounts(request);
  expect(after).toEqual({ ...before, Today: before.Today! + 1, Maintenance: before.Maintenance! + 1 });
  await expectCounts(page, after);
  await retry.click();
  const detail = page.getByRole("region", { name: "Maintenance request detail", exact: true }), state = detail.getByTestId("maintenance-current-state");
  await detail.getByRole("button", { name: "Start work", exact: true }).click();
  await expect(state).toHaveText("In progress");
  // Once a repair has started, only its work order still says that it is urgent.
  await expectCounts(page, after);
  await detail.getByLabel("What was repaired?", { exact: true }).fill("Replaced the outlet and tested it.");
  await detail.getByRole("button", { name: "Mark resolved", exact: true }).click();
  await expect(state).toHaveText("Resolved");
  await expectCounts(page, before);
});

test("a refresh reads the counts again, and an old number never stays when that fails", async ({ page, request }) => {
  await page.goto("/maintenance");
  const saved = await savedCounts(request);
  await expectCounts(page, saved);
  await page.route(orderList, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.getByRole("button", { name: "Refresh maintenance records", exact: true }).click();
  await expectCounts(page, { Today: null, Leasing: saved.Leasing, Maintenance: null });
  await page.unroute(orderList);
  await page.getByRole("alert").getByRole("button", { name: "Try again", exact: true }).click();
  await expectCounts(page, saved);
});

test("on a phone the menu opens from its button in two columns, with the counts and the day and night switch", async ({ page, request }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/leasing");
  const button = page.getByRole("button", { name: "Menu", exact: true }), night = page.getByRole("button", { name: "Switch to night", exact: true });
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(menu(page)).toBeHidden();
  await expect(night).toBeHidden();
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expectCounts(page, await savedCounts(request));
  const card = (await page.locator("aside").boundingBox())!, links = await menu(page).getByRole("link").all();
  const boxes = await Promise.all([...links, night].map(async (item) => (await item.boundingBox())!));
  expect(new Set(boxes.slice(0, links.length).map(({ x }) => Math.round(x))).size).toBe(2);
  for (const box of boxes) {
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(card.x);
    expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
  }
  await night.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await menu(page).getByRole("link", { name: "Maintenance", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What needs fixing?", exact: true })).toBeVisible();
  await expect(menu(page)).toBeHidden();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  // Escape closes it too, and the keyboard is back at the button.
  await button.press("Enter");
  await menu(page).getByRole("link", { name: "Leasing", exact: true }).press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(button).toBeFocused();
});

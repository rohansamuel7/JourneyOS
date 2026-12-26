import { expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { duration } from "../lib/figures";
import { metricNames } from "../lib/records";
import { displayMessage } from "../lib/presentation";
import { test } from "./today-page";

const api = "http://127.0.0.1:8000/api/v1";

/** Saves a resident's report through the API and returns what it answers. */
async function report(request: APIRequestContext, message: string) {
  const residents = await (await request.get(`${api}/customers?kind=RESIDENT`)).json();
  const response = await request.post(`${api}/events`, { headers: { Origin: "http://127.0.0.1:3000" }, data: {
    event_id: `m5:${randomUUID()}`, workflow: "MAINTENANCE", customer: { kind: "RESIDENT", id: residents.items[0].id }, message } });
  expect(response.ok()).toBeTruthy();
  return response.json();
}

test("unified navigation, journey replay and interactive graphs are read-only and responsive", async ({ page, request }) => {
  const mutations: string[] = [];
  page.on("request", (incoming) => { if (incoming.method() === "POST") mutations.push(incoming.url()); });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link")).toHaveCount(7);
  await nav.getByRole("link", { name: "Customer cases", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Everyone, and where they stand.", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^View case for/ }).first()).toBeVisible();
  await page.getByLabel("Case type").selectOption("MAINTENANCE");
  await expect(page.getByRole("cell", { name: "Maintenance", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "Leasing", exact: true })).toHaveCount(0);
  const first = page.getByRole("link", { name: /^View case for/ }).first();
  const href = await first.getAttribute("href");
  const actual = await (await request.get(`${api}${href}`)).json();
  await first.click();
  await expect(page.getByRole("heading", { name: actual.subject.display_name, exact: true })).toBeVisible();
  const history = page.getByRole("region", { name: "Case history" });
  await expect(history).toBeVisible();
  const timeline = await (await request.get(`${api}${href}/timeline?limit=25`)).json();
  for (const item of timeline.interactions.items) if (item.message) await expect(history).toContainText(displayMessage(item.message, item.event_type));
  await expect(page.getByRole("region", { name: "Work order", exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "Connections", exact: true }).click();
  // The full case has such a line as well, and stays on screen until the next page is ready.
  await expect(page.getByRole("heading", { name: "Every case is a line. Follow it.", exact: true })).toBeVisible();
  const stop = page.locator(".line-stop").nth(1);
  await expect(stop).toBeVisible();
  await stop.focus(); await page.keyboard.press("Enter");
  await expect(stop).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Selected record" }).getByRole("heading", { level: 3 })).toHaveText((await stop.locator("strong").textContent())!);
  await nav.getByRole("link", { name: "Leasing", exact: true }).click();
  await expect(page.getByRole("region", { name: "Leasing workspace" })).toBeVisible();
  await nav.getByRole("link", { name: "Maintenance", exact: true }).click();
  await expect(page.getByRole("region", { name: "New report", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(nav.getByRole("link", { name: "AI activity", exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "AI activity", exact: true }).click();
  const { total } = await (await request.get(`${api}/agent-runs?limit=1`)).json();
  await expect(page.getByRole("heading", { level: 1, name: total ? /^The AI (did|finished|started) / : "The AI has not done anything yet." })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(mutations).toEqual([]);
  await page.screenshot({ path: "test-results/m5-mobile.png", fullPage: true });
});

test("activity shows actual execution and audited tools with unavailable mock usage", async ({ page, request }) => {
  const result = await report(request, "A separate kitchen sink is dripping slowly.");
  await page.goto(`/activity?run=${result.run_id}`);
  const evidence = page.getByRole("region", { name: "Saved AI action" });
  await evidence.getByText("Technical details", { exact: true }).first().click();
  await expect(evidence).toContainText(result.run_id);
  await expect(evidence).toContainText("find_existing_work_orders");
  await expect(evidence).toContainText("create_work_order");
  await expect(evidence).toContainText("Not available in mock mode");
  await expect(evidence).toContainText("Work order created");
  await expect(evidence.locator(".log-text").first()).toHaveText(/^Recorded by (rules|AI|your team)/);
});

function inSameMinute(time: string): string {
  const moment = new Date(time);
  moment.setUTCSeconds((moment.getUTCSeconds() + 7) % 60);
  return moment.toISOString();
}

test("connections tell two similar cases apart and say where each message came from", async ({ page, request }) => {
  const message = "The bedroom blind will not close.", { journey_id: id } = await report(request, message), twin = randomUUID();
  // The same resident can have two cases about the same thing in the same status, opened in the same minute. Only these two are
  // listed, because other tests save cases less than a second apart, and no time can tell those from each other.
  type Saved = { id: string; journey_id?: string; created_at: string };
  await page.route(/\/api\/v1\/(journeys|maintenance-requests|work-orders)\?/, async (route) => {
    const response = await route.fetch(), list = await response.json(), own = (list.items as Saved[]).filter((item) => (item.journey_id ?? item.id) === id);
    const items = [...own, ...own.map((item) => item.journey_id ? { ...item, id: randomUUID(), journey_id: twin } : { ...item, id: twin, created_at: inSameMinute(item.created_at) })];
    await route.fulfill({ response, json: { ...list, items, total: items.length, has_more: false } });
  });
  await page.goto("/context");
  const cases = page.getByLabel("Choose a case", { exact: true });
  await expect(cases).toBeVisible();
  const names = await cases.locator("option").allTextContents();
  expect(names).toHaveLength(2);
  expect(names[0]).not.toBe(names[1]);
  // They are about the same, so only the seconds are left to tell them apart.
  expect(new Set(names.map((name) => name.replace(/:\d\d(?= [AP]M)/, ""))).size).toBe(1);
  await cases.selectOption(id);
  await page.getByRole("button", { name: `Customer message ${message}`, exact: true }).click();
  const details = page.getByRole("region", { name: "Selected record" });
  await expect(details).toContainText(/^Customer message/);
  await expect(details.getByRole("heading", { level: 3 })).toHaveText(message);
});

test("saved evaluations persist real assertions and never alter operational metrics", async ({ page, request }) => {
  const before = (await (await request.get(`${api}/metrics`)).json()).metrics;
  const orders = (await (await request.get(`${api}/work-orders`)).json()).total;
  await page.goto("/evaluations");
  const completed = page.waitForResponse((response) => response.url().endsWith("/api/v1/evaluations") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Run checks", exact: true }).click();
  const response = await completed;
  expect(response.ok()).toBeTruthy();
  const result = await response.json();
  expect(result.status).toBe("SUCCEEDED");
  expect(result.total).toBe(11);
  const detail = page.getByRole("region", { name: "Check details" });
  await expect(detail).toContainText(result.id);
  await detail.getByText("Technical details", { exact: true }).first().click();
  await expect(detail.getByText("Pass", { exact: true })).toHaveCount(result.passed);
  await page.reload();
  await page.getByRole("button", { name: "All sample cases", exact: true }).first().click();
  await expect(detail).toContainText(result.id);
  expect((await (await request.get(`${api}/metrics`)).json()).metrics).toEqual(before);
  expect((await (await request.get(`${api}/work-orders`)).json()).total).toBe(orders);
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Today", exact: true }).click();
  for (const name of metricNames) {
    const { value, numerator, denominator } = before[name];
    const display = name === "leasing_recovery_rate" ? `${numerator} of ${denominator}`
      : name === "average_maintenance_resolution_time" ? duration(numerator / denominator) : value.toLocaleString();
    await expect(page.getByTestId(`metric-${name}`).locator(".metric-value")).toHaveText(display);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/m5-desktop.png", fullPage: true });
});

test("evaluation uncertain delivery retries the same event without creating another run", async ({ page, request }) => {
  const before = (await (await request.get(`${api}/evaluations`)).json()).total;
  const payloads: string[] = [];
  await page.route("**/api/v1/evaluations", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    payloads.push(route.request().postData()!);
    if (payloads.length === 1) { expect((await route.fetch()).ok()).toBeTruthy(); await route.abort("connectionreset"); }
    else await route.continue();
  });
  await page.goto("/evaluations");
  await page.getByRole("combobox", { name: "Sample case", exact: true }).selectOption("C");
  await page.getByRole("button", { name: "Run checks", exact: true }).click();
  await expect(page.getByRole("region", { name: "Sample case checks" }).getByRole("alert")).toContainText("We could not confirm that the checks were saved.");
  await expect(page.getByRole("button", { name: "Run checks", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Retry last action", exact: true }).click();
  await expect(page.getByRole("region", { name: "Check details" })).toContainText("Completed");
  await expect(page.getByRole("group", { name: "Selected check details", exact: true })).toBeFocused();
  expect(payloads).toHaveLength(2); expect(payloads[0]).toBe(payloads[1]);
  expect((await (await request.get(`${api}/evaluations`)).json()).total).toBe(before + 1);
});

test("new pages show visible service errors without invented records", async ({ page }) => {
  await page.route("**/api/v1/agent-runs?*", (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto("/activity");
  await expect(page.getByRole("region", { name: "All actions" }).getByRole("alert")).toContainText("503");
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await page.route("**/api/v1/evaluations?*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"items":[{"status":"SUCCEEDED"}]}' }));
  await page.goto("/evaluations");
  await expect(page.getByRole("region", { name: "Saved checks" }).getByRole("alert")).toContainText("could not be verified");
  await expect(page.locator("tbody tr")).toHaveCount(0);
});

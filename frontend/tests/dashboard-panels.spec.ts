import { expect, test, type Page as BrowserPage } from "@playwright/test";
import { attentionItems, caseMix } from "../lib/attention";
import { easternTime } from "../lib/format";
import type { DashboardData, JourneyRecord, Page, WorkOrderRecord } from "../lib/records";
import { statusLook } from "../lib/status";
import { allRecords, answerWith } from "./today-page";

const page = <T,>(items: T[]): Page<T> => ({ items, total: items.length, limit: 100, offset: 0, has_more: false });
const person = (id: string, kind: "PROSPECT" | "RESIDENT") => ({ id, kind, display_name: `Demo ${id}`, apartment_id: null, budget_cents: null });
function records(cases: [id: string, workflow: string, state: string][], orders: [journey: string, status: string, priority: string][]): DashboardData {
  return { properties: page([]), metrics: {} as DashboardData["metrics"], prospects: page([person("prospect", "PROSPECT")]), residents: page([person("resident", "RESIDENT")]),
    apartments: page([{ id: "home", property_id: "property", unit_label: "201", monthly_rent_cents: 0, bedrooms: 1, pets_allowed: true, availability: "LEASED" }]),
    journeys: page(cases.map(([id, workflow, state]) => ({ id, workflow, state, property_id: "property", created_at: "2026-12-22T12:00:00Z",
      prospect_id: workflow === "LEASING" ? "prospect" : null, resident_id: workflow === "LEASING" ? null : "resident" }))),
    workOrders: page(orders.map(([journey, status, priority]): WorkOrderRecord => ({ id: `order-${journey}`, journey_id: journey, apartment_id: "home",
      category: "ELECTRICAL", location: "KITCHEN", status, priority }))) };
}
const busy = records([["offered", "LEASING", "ALTERNATIVE_OFFERED"], ["at-risk", "LEASING", "AT_RISK"], ["searching", "LEASING", "ACTIVE"],
  ["escalated", "MAINTENANCE", "ESCALATED"], ["repairing", "MAINTENANCE", "IN_PROGRESS"], ["ended", "MAINTENANCE", "CLOSED"]],
[["escalated", "OPEN", "URGENT"], ["repairing", "IN_PROGRESS", "URGENT"], ["ended", "CLOSED", "URGENT"], ["on-another-page", "OPEN", "URGENT"]]);

test("each case asks for attention once, with the most pressing first", () => {
  expect(attentionItems(busy).map(({ journeyId, name, status, reason }) => [journeyId, name, status, reason])).toEqual([
    ["escalated", "Demo resident", "ESCALATED", "Electrical, kitchen"], ["repairing", "Demo resident", "URGENT", "Electrical, kitchen"],
    ["on-another-page", "Apartment 201", "URGENT", "Electrical, kitchen"], ["at-risk", "Demo prospect", "AT_RISK", "Create an offer that meets their needs"],
    ["offered", "Demo prospect", "ALTERNATIVE_OFFERED", "Check the offer and record the outcome"]]);
  expect(attentionItems(records([["ended", "MAINTENANCE", "RESOLVED"]], [["ended", "RESOLVED", "URGENT"]]))).toEqual([]);
  // With only leasing listed, an urgent repair is not a case on another page. It is a case that nobody asked to see.
  expect(attentionItems(records([["at-risk", "LEASING", "AT_RISK"]], [["repairing", "IN_PROGRESS", "URGENT"]]), "LEASING").map(({ journeyId }) => journeyId)).toEqual(["at-risk"]);
});

test("the parts of each case type add up, and an urgent repair counts as needing attention", () => {
  expect(caseMix(busy)).toEqual([{ workflow: "LEASING", total: 3, attention: 2, underWay: 1, finished: 0 },
    { workflow: "MAINTENANCE", total: 3, attention: 2, underWay: 0, finished: 1 }]);
  // After a review the started repair is still there, as work under way.
  const workOrders = page(busy.workOrders.items.map((order) => ({ ...order, reviewed_at: "2026-12-22T13:00:00Z" })));
  expect(caseMix({ ...busy, workOrders })[1]).toEqual({ workflow: "MAINTENANCE", total: 3, attention: 1, underWay: 1, finished: 1 });
});

test("a status nobody has styled yet still shows, in the plain style", () => {
  expect(statusLook("A_LATER_STATUS")).toEqual({ tone: "neutral", mark: "dot" });
  expect(statusLook("escalated")).toEqual(statusLook("ESCALATED"));
});

test("with more cases than the page reads, its counts say that there may be more", async ({ page: browser }) => {
  await answerWith<JourneyRecord>(browser, /\/api\/v1\/journeys\?/, ([saved]) => Array.from({ length: 1100 }, (_, index) => ({ ...saved, id: `case-${index}`, state: index ? "RESOLVED" : "AT_RISK" })));
  await browser.goto("/");
  await expect(browser.getByRole("heading", { level: 1 })).toHaveText(/^At least \w+ things? needs? you today\.$/);
  await expect(browser.getByRole("region", { name: "Needs you", exact: true })).toContainText("Only the latest 1,000 cases are checked here.");
  await expect(browser.getByRole("region", { name: "Journey distribution", exact: true }).getByRole("button")).toContainText(["of the latest 1,000 cases", "of the latest 1,000 cases"]);
});

test("choosing a type opens All records with only its cases, and changes neither the counts nor what needs someone", async ({ page: browser }) => {
  await browser.route(/\/api\/v1\/work-orders\?/, async (route) => {
    const response = await route.fetch(), list = await response.json();
    await route.fulfill({ response, json: { ...list, items: list.items.map((order: WorkOrderRecord) => ({ ...order, status: "OPEN", priority: "URGENT" })) } });
  });
  await browser.goto("/", { waitUntil: "networkidle" });
  const waiting = browser.getByRole("region", { name: "Needs you", exact: true }), types = browser.getByRole("region", { name: "Journey distribution", exact: true });
  const leasing = types.getByRole("button", { name: /^Leasing/ }), repairs = types.getByRole("button", { name: /^Maintenance/ }), headline = browser.getByRole("heading", { level: 1 });
  const { toggle } = allRecords(browser), rows = browser.getByRole("table", { name: "Customer cases", exact: true }).locator("tbody tr"), said = await headline.innerText();
  // Both places count the same cases. The list has its own filter, so this choice leaves it alone.
  for (const [kind, type] of [["Leasing", leasing], ["Maintenance", repairs]] as const) {
    await waiting.getByRole("button", { name: kind, exact: true }).click();
    await expect(type).toContainText(`Needs attention ${await waiting.locator(".task").count()}`);
  }
  await waiting.getByRole("button", { name: "All", exact: true }).click();
  const numbers = async () => (await types.getByRole("button").allInnerTexts()).map((text) => text.match(/\d+/g)!.map(Number));
  const all = await waiting.locator(".task").count(), counts = await numbers(), listed: number[] = [];
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(types.getByText("Show these cases", { exact: true })).toHaveCount(2);
  // Choosing the one that is shown already keeps it. Only the filter itself lists every case again.
  for (const [kind, type] of [["Leasing", leasing], ["Leasing", leasing], ["Maintenance", repairs]] as const) {
    await type.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(browser.getByLabel("Case type", { exact: true })).toHaveValue(kind.toUpperCase());
    await expect(rows.locator('[data-name="Case type"]').filter({ hasNotText: kind })).toHaveCount(0);
    // The block says which cases are listed now.
    await expect(type).toContainText("Shown below");
    await expect(types.getByText("Show these cases", { exact: true })).toHaveCount(1);
    // The recent activity follows, and its name says so on every tab. The name never comes before its rows.
    const activity = browser.getByRole("region", { name: `Recent ${kind.toLowerCase()} activity`, exact: true });
    await activity.waitFor();
    expect(await activity.locator(".type-icon").evaluateAll((icons) => [...new Set(icons.map((icon) => icon.getAttribute("data-workflow")))])).toEqual([kind.toUpperCase()]);
    await expect(activity).toHaveAttribute("aria-busy", "false");
    listed.push(await rows.count());
    expect(await numbers()).toEqual(counts);
    await expect(waiting.locator(".task")).toHaveCount(all);
    await expect(headline).toHaveText(said);
  }
  const [[leads], [homes]] = counts;
  expect(listed).toEqual([leads, leads, homes]);
  await browser.getByLabel("Case type", { exact: true }).selectOption("");
  await expect(rows).toHaveCount(leads + homes);
  await expect(browser.getByRole("region", { name: "Recent customer activity", exact: true })).toBeVisible();
  await expect(types.getByText("Show these cases", { exact: true })).toHaveCount(2);
});

/** The chart's parts, and what it says it is reading. */
async function openChart(browser: BrowserPage) {
  await browser.goto("/", { waitUntil: "networkidle" });
  const chart = browser.getByRole("region", { name: "Open cases over time", exact: true }), plot = chart.locator(".plot");
  const slider = chart.getByRole("slider", { name: "Point on the open cases chart", exact: true });
  await expect(slider).toBeAttached();
  await plot.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await plot.boundingBox())!;
  return { chart, plot, slider, read: chart.locator(".trend-head p"), at: (share: number): [number, number] => [x + width * share, y + height / 2] };
}

test("the open cases chart repeats the API's counts for both periods and can be read with the keyboard", async ({ page: browser }) => {
  const counts = new Map<string, number>();
  browser.on("response", async (response) => {
    const url = new URL(response.url()), end = url.searchParams.get("end");
    if (url.pathname.endsWith("/api/v1/metrics") && end) counts.set(end, (await response.json()).metrics.active_journeys.value);
  });
  const { chart, slider, read } = await openChart(browser);
  for (const how of ["Counted each midnight", "Counted every 3 hours"]) {
    await expect(read).toHaveText(how);
    const top = Math.max(...(await chart.locator(".plot-line").allInnerTexts()).map(Number));
    const [from, to] = await browser.locator(".metric-period time").evaluateAll((times) => times.map((time) => Date.parse(time.getAttribute("datetime")!)));
    const points = (await chart.locator("polyline").getAttribute("points"))!.split(" "), line = points.map((point) => point.split(",").map(Number));
    // Every reading has its own dot, because the line between two of them is only a guess.
    expect((await chart.locator("svg path").getAttribute("d"))!.match(/[^Mh]+(?=h0)/g)).toEqual(points);
    const now = await browser.getByTestId("metric-active_journeys").locator(".metric-value").innerText();
    await slider.focus();
    await expect(slider).toHaveAttribute("aria-valuetext", new RegExp(`^${now} at `));
    await browser.keyboard.press("Home");
    // The last point is the count on the first card. Each of the others was asked for by its own time.
    expect(points.length).toBeGreaterThanOrEqual(9);
    await expect.poll(() => counts.size).toBe(points.length - 1);
    for (const [index, end] of [...counts.keys()].sort().entries()) {
      // The line and its dot stand where this time and this count belong on the chart's own scale.
      const right = (Date.parse(end) - from) / (to - from) * 100, down = 100 - counts.get(end)! / top * 100;
      expect(line[index][0], end).toBeCloseTo(right, 1);
      expect(line[index][1], end).toBeCloseTo(down, 1);
      const dot = await chart.locator(".plot-dot").evaluate(({ style }) => [parseFloat(style.left), 100 - parseFloat(style.bottom)]);
      expect(Math.hypot(dot[0] - line[index][0], dot[1] - line[index][1]), end).toBeLessThan(0.1);
      const reading = `${counts.get(end)} at ${easternTime(end)}`;
      await expect(slider).toHaveAttribute("aria-valuetext", reading);
      await expect(chart.getByText(reading, { exact: true })).toBeVisible();
      await browser.keyboard.press("ArrowRight");
    }
    await expect(slider).toHaveAttribute("aria-valuetext", new RegExp(`^${now} at `));
    await slider.blur();
    counts.clear();
    await browser.getByLabel("Reporting period").selectOption("24");
  }
});

test("pointing at the chart, pressing it and the arrow keys all read the same point", async ({ page: browser }) => {
  const { slider, read, at } = await openChart(browser);
  for (const share of [0.1, 0.35, 0.52, 0.8]) {
    await browser.mouse.move(...at(share));
    const pointed = await read.innerText();
    await browser.mouse.down();
    await browser.mouse.up();
    await expect(read).toHaveText(pointed);
    await expect(slider).toHaveAttribute("aria-valuetext", pointed);
  }
  // The pressed point stays when the mouse leaves, and the arrow keys go on from it.
  const pressed = await read.innerText();
  await browser.mouse.move(0, 0);
  await expect(read).toHaveText(pressed);
  await browser.keyboard.press("ArrowLeft");
  await expect(read).not.toHaveText(pressed);
  // A mouse that only passes over shows its own point, then gives the keyboard's back.
  const held = await read.innerText();
  await browser.mouse.move(...at(0.1));
  await expect(read).not.toHaveText(held);
  await expect(slider).toHaveAttribute("aria-valuetext", held);
  await browser.mouse.move(0, 0);
  await expect(read).toHaveText(held);
  await slider.blur();
  await expect(read).toHaveText("Counted each midnight");
  await browser.getByLabel("Reporting period").selectOption("24");
  await expect(read).toHaveText("Counted every 3 hours");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the chart keeps what was tapped after the finger lifts", async ({ page: browser }) => {
    const { read, at } = await openChart(browser);
    await browser.touchscreen.tap(...at(0.1));
    const first = await read.innerText();
    expect(first).toMatch(/^\d+ at /);
    await browser.touchscreen.tap(...at(0.8));
    await expect(read).toHaveText(/^\d+ at /);
    await expect(read).not.toHaveText(first);
  });
});

test("the chart shows in Windows high contrast, whatever theme was chosen", async ({ page: browser }) => {
  await browser.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await browser.addInitScript(() => localStorage.setItem("journeyos-theme", "light"));
  const { chart, slider } = await openChart(browser);
  await slider.focus();
  await browser.keyboard.press("Home");
  const color = (selector: string, name: "backgroundColor" | "stroke") => chart.locator(selector).evaluate((element, key) => getComputedStyle(element)[key], name);
  const words = await chart.locator("h2").evaluate((element) => getComputedStyle(element).color);
  expect(words).not.toBe(await chart.evaluate((element) => getComputedStyle(element).backgroundColor));
  expect([await color("polyline", "stroke"), await color(".plot-dot", "backgroundColor"), await color(".plot-cursor", "backgroundColor")]).toEqual([words, words, words]);
});

test("only the chart gives way when the earlier counts cannot be loaded", async ({ page: browser }) => {
  await browser.route(/\/api\/v1\/metrics\?end=/, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await browser.goto("/");
  const chart = browser.getByRole("region", { name: "Open cases over time", exact: true });
  await expect(chart.getByRole("alert")).toContainText("Earlier counts could not be loaded");
  await expect(chart.getByRole("slider")).toHaveCount(0);
  await expect(browser.locator(".metric-card")).toHaveCount(4);
  await expect(browser.getByRole("region", { name: "Needs you", exact: true })).toBeVisible();
  // The first card draws the same counts. Without them it has no line, and its figure stays.
  await expect(browser.getByTestId("metric-active_journeys").locator("svg")).toHaveCount(0);
  await expect(browser.getByTestId("metric-active_journeys").locator(".metric-value")).toHaveText(/^\d+$/);
});

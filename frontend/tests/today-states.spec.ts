import { expect, type Page as BrowserPage } from "@playwright/test";
import type { MaintenanceRequest } from "../lib/maintenance-types";
import type { ApartmentRecord, JourneyRecord, Page, WorkOrderRecord } from "../lib/records";
import { allRecords, answerWith, flooding, openToday, report, test } from "./today-page";

const lists = { cases: /\/api\/v1\/journeys\?/, orders: /\/api\/v1\/work-orders\?/, homes: /\/api\/v1\/apartments\?/, reports: /\/api\/v1\/maintenance-requests\?/ };

/** Changes what the API answers for one list, on its way to the page. It always starts from the first page of that list, because a later one can be empty. */
async function change<T>(page: BrowserPage, list: RegExp, edit: (answer: Page<T>) => Page<T>) {
  await page.route(list, async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.delete("offset");
    const response = await route.fetch({ url: url.href });
    await route.fulfill({ response, json: edit(await response.json()) });
  });
}
/** Many urgent repairs, each in its own apartment. `urgent` is how many. */
async function crowd(page: BrowserPage, urgent: number, more = false) {
  const id = (kind: number, index: number) => `${kind}0000000-0000-4000-8000-${String(index).padStart(12, "0")}`, every = Array.from({ length: urgent }, (_, index) => index);
  const resize = <T,>(answer: Page<T>, items: T[]): Page<T> => ({ ...answer, items, total: items.length, offset: 0, has_more: false });
  await change<JourneyRecord>(page, lists.cases, (answer) => ({ ...resize(answer, every.map((index) => ({ ...answer.items.find((item) => item.workflow === "MAINTENANCE")!,
    id: id(1, index), state: "ESCALATED" }))), has_more: more }));
  await change<WorkOrderRecord>(page, lists.orders, (answer) => resize(answer, every.map((index) => ({ ...answer.items[0], id: id(2, index), journey_id: id(1, index),
    apartment_id: id(3, index), category: "HVAC", location: "BEDROOM", status: "OPEN", priority: "URGENT" }))));
  await change<ApartmentRecord>(page, lists.homes, (answer) => resize(answer, Array.from({ length: 20 }, (_, index) => ({ ...answer.items[0], id: id(3, index),
    unit_label: `${1 + Math.floor(index / 4)}0${1 + index % 4}` }))));
}

test("with nothing to do the page says so, in the headline, the list and the panel", async ({ page }) => {
  for (const list of [lists.cases, lists.orders]) await change(page, list, (answer) => ({ ...answer, items: [], total: 0, has_more: false }));
  const { list, rows, panel } = await openToday(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing needs you. Go get a coffee.");
  await expect(rows).toHaveCount(0);
  await expect(list).toContainText("All clear here");
  await expect(panel).toContainText("Nice work");
  await expect(page.locator(".window")).toHaveCount(12);
  await expect(page.locator("button.window")).toHaveCount(0);
});

test("with more repairs than the API gives at once no emergency is missed, and none waits behind Show all", async ({ page }) => {
  // Of 150 cases the oldest ten are emergencies, and their work orders and reports come last as well. Three more are only urgent.
  const every = Array.from({ length: 150 }, (_, index) => index), emergency = (index: number) => index >= 140, urgent = (index: number) => index >= 137;
  await answerWith<JourneyRecord>(page, lists.cases, (saved) => every.map((index) => ({ ...saved.find(({ workflow }) => workflow === "MAINTENANCE")!, id: `case-${index}`, state: urgent(index) ? "ESCALATED" : "WORK_ORDER_CREATED" })));
  await answerWith<WorkOrderRecord>(page, lists.orders, ([saved]) => every.map((index) => ({ ...saved, id: `order-${index}`, journey_id: `case-${index}`, category: "OTHER", location: "KITCHEN", status: "OPEN", priority: urgent(index) ? "URGENT" : "NORMAL" })));
  await answerWith<MaintenanceRequest>(page, lists.reports, ([saved]) => every.map((index) => ({ ...saved, id: `report-${index}`, journey_id: `case-${index}`, work_order_id: `order-${index}`, triage: emergency(index) ? flooding : null })));
  await page.goto("/", { waitUntil: "networkidle" });
  const list = page.getByRole("region", { name: "Needs you", exact: true }), rows = list.locator(".task");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("13 things need you today.");
  await expect(rows).toHaveCount(10);
  for (const row of await rows.all()) await expect(row).toContainText("Emergency");
  await expect(list.getByRole("button", { name: "Show all 13", exact: true })).toBeVisible();
  await expect(list.locator(".task-note")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Cases by type", exact: true })).toContainText("Needs attention 13");
});

test("a long list starts with eight cases, every window belongs to a home with work, and a window can open a later case", async ({ page }) => {
  await crowd(page, 14, true);
  const { rows, panel } = await openToday(page), windows = page.locator("button.window"), all = page.getByRole("button", { name: "Show all 14", exact: true });
  await expect(rows).toHaveCount(14);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("At least 14 things need you today.");
  await expect(page.getByText("Only the latest 1,000 cases are checked here.", { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(8);
  await expect(windows).toHaveCount(12);
  await windows.filter({ hasText: "304" }).click();
  await expect(rows).toHaveCount(14);
  await expect(panel).toContainText("apartment 304");
  await windows.filter({ hasText: "101" }).click();
  await expect(rows).toHaveCount(8);
  await all.click();
  await expect(rows).toHaveCount(14);
  // The button is gone, so the keyboard goes on with the first case that was not there before.
  await expect(rows.nth(8)).toBeFocused();
  // Beside such a list the panel stays in view.
  await rows.last().scrollIntoViewIfNeeded();
  await expect(panel).toBeInViewport({ ratio: 0.9 });
});

test("details that cannot be read are named, and everything else stays usable", async ({ page }) => {
  await crowd(page, 2);
  await page.route(lists.reports, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  const { list, rows, panel, cards } = await openToday(page);
  await expect(list.getByRole("alert").filter({ hasText: "emergency labels may be missing" })).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(cards).toHaveCount(4);
  // These two cases exist only in the lists, so the API has no details for them.
  await expect(panel.getByRole("alert")).toContainText("We could not open this case.");
  for (const pattern of Object.values(lists)) await page.unroute(pattern);
  await page.getByRole("button", { name: "Refresh data", exact: true }).click();
  await expect(list.getByRole("alert")).toHaveCount(0);
});

test("when the records cannot be loaded, the connection can be checked on the page itself", async ({ page }) => {
  await page.route(lists.cases, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "Today could not be loaded" })).toBeVisible();
  const health = page.getByRole("region", { name: "Service health", exact: true });
  await expect(health.getByRole("status")).toContainText("Connected");
  await expect(health.getByRole("button", { name: "Check connection", exact: true })).toBeEnabled();
  // There are no records to open yet. Once there are, the connection is among them.
  await expect(allRecords(page).section).toHaveCount(0);
  await page.unroute(lists.cases);
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(allRecords(page).toggle).toHaveAttribute("aria-expanded", "false");
  await expect(health).toHaveCount(0);
});

test("a case that could not be opened opens on another try", async ({ page, request }) => {
  await report(request, "There is no water in the kitchen.");
  const details = /\/api\/v1\/work-orders\/[^/?]+$/;
  await page.route(details, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  const { row, panel } = await openToday(page);
  await row("Repair needed, kitchen").click();
  await expect(panel.getByRole("alert")).toContainText("We could not open this case.");
  await page.unroute(details);
  await panel.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(panel.locator(".task-steps")).toBeVisible();
});

test("a card turns over to say how its figure is counted, in the same words as below, and keeps its size", async ({ page }) => {
  const { cards } = await openToday(page);
  await page.getByLabel("Reporting period", { exact: true }).selectOption("24");
  await page.getByText("How these are counted", { exact: true }).click();
  const rules = page.getByRole("region", { name: "About these figures", exact: true }).locator("dd");
  for (let index = 0; index < 4; index += 1) {
    const card = cards.nth(index), size = await card.boundingBox(), value = await card.locator(".metric-value").innerText();
    if (index % 2) await card.press("Enter"); else await card.click();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    const back = (await card.locator(".metric-back > span").textContent())!.split(`${value}. `)[1];
    expect(await rules.nth(index).innerText()).toContain(back);
    await page.mouse.move(0, 0);
    await expect.poll(async () => (await card.boundingBox())!.height).toBe(size!.height);
    if (index % 2) await card.press("Space"); else await card.click();
    await expect(card.locator(".metric-value")).toHaveText(value);
  }
});

for (const [width, height] of [[1280, 720], [1920, 1080], [768, 1024], [390, 844], [375, 812]]) {
  test(`the place of everything is kept while the records load at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // On the smallest phone a wide time such as "10:04 PM" takes one more row. So it is always the same time here, on the page and in its answer.
    const week = { start: "2026-12-10T19:07:00Z", end: "2026-12-17T19:07:00Z" };
    await page.clock.setFixedTime(week.end);
    await page.route(/\/api\/v1\/metrics\?/, async (route) => { const response = await route.fetch(); await route.fulfill({ response, json: { ...await response.json(), ...week } }); });
    let start = () => {}, answer = () => {};
    const started = new Promise<void>((resolve) => { start = resolve; }), released = new Promise<void>((resolve) => { answer = resolve; });
    await page.route(/\/_next\/static\/.*\.js/, async (route) => { await started; await route.continue(); });
    await page.route(lists.cases, async (route) => { await released; await route.continue(); });
    const places = () => page.locator(".sky h1, .figures, .figure-notes, .today").evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().top)));
    // The page is built in advance and shows for a moment before it starts. Only then does it know the date.
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Loading workspace…", { exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const built = await places();
    expect(built).toHaveLength(4);
    start();
    await expect(page.locator(".sky-top > p")).toBeVisible();
    // On a phone the date takes a row of its own, and everything else moves down with the headline.
    const before = await places(), row = width < 768 ? before[0] - built[0] : 0;
    expect(before).toEqual(built.map((top) => top + row));
    answer();
    await expect(page.locator(".task").first()).toBeVisible();
    expect(await places()).toEqual(before);
  });
}

test("on a phone a chosen case comes into view, and the page comes back to it after a window is pressed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 812 });
  await crowd(page, 6);
  const { rows, panel } = await openToday(page), top = async () => Math.round((await panel.boundingBox())!.y);
  await rows.last().click();
  await expect(panel).toBeFocused();
  await expect.poll(top).toBeLessThan(812 / 2);
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator("button.window").first().click();
  await expect.poll(top).toBeLessThan(812 / 2);
  await expect(panel.getByRole("heading", { level: 2 })).toBeInViewport();
});

test("nothing lifts or slides when motion is reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await crowd(page, 2);
  const { cards, rows } = await openToday(page), moved = (target: typeof rows) => target.evaluate((element) => getComputedStyle(element).translate);
  await cards.first().hover();
  await expect.poll(() => moved(cards.first())).toBe("0px -6px");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => moved(cards.first())).toBe("none");
  await rows.last().hover();
  expect(await moved(rows.last())).toBe("none");
});

test("what is chosen, lit and focused can be seen in Windows high contrast", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await crowd(page, 2);
  const { rows, cards } = await openToday(page), border = (target: typeof rows) => target.evaluate((element) => getComputedStyle(element).borderTopWidth);
  expect([await border(rows.first()), await border(rows.nth(1)), await border(cards.first())]).toEqual(["1px", "0px", "1px"]);
  const fill = (selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(await fill("button.window")).not.toBe(await fill("span.window"));
  const filter = page.getByLabel("Reporting period", { exact: true });
  await filter.focus();
  await expect(filter).toHaveCSS("outline-style", "solid");
});
